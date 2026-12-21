/**
 * Personal loan tracking between participants. Completely separate from the chip ledger.
 * Money is held in minor units (pence/cents) as integers. Interest is a fixed, one-off
 * simple interest on the original principal: Interest = Principal × Rate / 100.
 * No time-based or compounding interest is ever applied.
 */

export interface Repayment {
  id: string;
  amount: number; // minor units
  date: string; // YYYY-MM-DD
  recordedBy: string; // profile id
  /** Counts toward the balance once the lender has confirmed receiving it. */
  confirmed: boolean;
  borrowerAck: boolean;
  note: string;
  at: number;
}

export interface LoanEvent {
  at: number;
  by: string;
  type: string;
  amount?: number;
  text: string;
}

export interface Loan {
  id: string;
  lenderId: string;
  lenderName: string;
  borrowerId: string;
  borrowerName: string;
  principal: number; // minor units
  /** Interest rate in basis points (1000 = 10%). */
  rateBp: number;
  currency: string;
  loanDate: string;
  notes: string;
  createdBy: string;
  createdAt: number;
  lenderAck: boolean;
  borrowerAck: boolean;
  repayments: Repayment[];
  events: LoanEvent[];
}

export interface LoanFigures {
  principal: number;
  interest: number;
  totalDue: number;
  repaid: number;
  pending: number;
  outstanding: number;
  status: 'awaiting_acknowledgement' | 'active' | 'repaid';
}

export class LoanError extends Error {}

/** Simple interest, applied once to the principal, rounded half-up to the nearest minor unit. */
export function simpleInterest(principalMinor: number, rateBp: number): number {
  return Math.floor((principalMinor * rateBp + 5000) / 10000);
}

export function figures(loan: Loan): LoanFigures {
  const interest = simpleInterest(loan.principal, loan.rateBp);
  const totalDue = loan.principal + interest;
  const repaid = loan.repayments.filter((r) => r.confirmed).reduce((s, r) => s + r.amount, 0);
  const pending = loan.repayments.filter((r) => !r.confirmed).reduce((s, r) => s + r.amount, 0);
  const outstanding = Math.max(0, totalDue - repaid);
  const status = outstanding === 0 ? 'repaid' : !loan.lenderAck || !loan.borrowerAck ? 'awaiting_acknowledgement' : 'active';
  return { principal: loan.principal, interest, totalDue, repaid, pending, outstanding, status };
}

/** Parse "12.5" (percent) into basis points. */
export function percentToBp(pct: number): number {
  if (!Number.isFinite(pct) || pct < 0 || pct > 1000) throw new LoanError('Interest must be between 0% and 1000%.');
  const bp = Math.round(pct * 100);
  if (Math.abs(bp - pct * 100) > 1e-6) throw new LoanError('Interest can have at most two decimal places.');
  return bp;
}

/** Parse "500" or "500.25" major units into minor units. */
export function toMinor(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) throw new LoanError('Amount must be more than zero.');
  const m = Math.round(amount * 100);
  if (Math.abs(m - amount * 100) > 1e-6) throw new LoanError('Amounts can have at most two decimal places.');
  if (m > 100_000_000_00) throw new LoanError('Amount is too large.');
  return m;
}

export function formatMoney(minor: number, currency: string): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const major = Math.floor(abs / 100).toLocaleString('en-GB');
  const cents = String(abs % 100).padStart(2, '0');
  return `${sign}${currency}${major}.${cents}`;
}

export function createLoan(input: {
  id: string;
  lenderId: string;
  lenderName: string;
  borrowerId: string;
  borrowerName: string;
  principal: number;
  rateBp: number;
  currency: string;
  loanDate: string;
  notes: string;
  createdBy: string;
  now: number;
}): Loan {
  if (input.lenderId === input.borrowerId) throw new LoanError('Lender and borrower must be different people.');
  if (!Number.isInteger(input.principal) || input.principal <= 0) throw new LoanError('Principal must be more than zero.');
  if (!Number.isInteger(input.rateBp) || input.rateBp < 0) throw new LoanError('Invalid interest rate.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.loanDate)) throw new LoanError('Loan date must be a valid date.');
  if (input.createdBy !== input.lenderId && input.createdBy !== input.borrowerId) throw new LoanError('You must be the lender or the borrower.');
  const loan: Loan = {
    id: input.id,
    lenderId: input.lenderId,
    lenderName: input.lenderName,
    borrowerId: input.borrowerId,
    borrowerName: input.borrowerName,
    principal: input.principal,
    rateBp: input.rateBp,
    currency: input.currency || '£',
    loanDate: input.loanDate,
    notes: (input.notes || '').slice(0, 500),
    createdBy: input.createdBy,
    createdAt: input.now,
    lenderAck: input.createdBy === input.lenderId,
    borrowerAck: input.createdBy === input.borrowerId,
    repayments: [],
    events: [],
  };
  const f = figures(loan);
  const who = input.createdBy === input.lenderId ? input.lenderName : input.borrowerName;
  loan.events.push({
    at: input.now,
    by: input.createdBy,
    type: 'created',
    amount: loan.principal,
    text: `${who} recorded a loan of ${formatMoney(loan.principal, loan.currency)} from ${loan.lenderName} to ${loan.borrowerName} at ${loan.rateBp / 100}% simple interest (${formatMoney(f.interest, loan.currency)}). Total due ${formatMoney(f.totalDue, loan.currency)}.`,
  });
  return loan;
}

function role(loan: Loan, profileId: string): 'lender' | 'borrower' {
  if (profileId === loan.lenderId) return 'lender';
  if (profileId === loan.borrowerId) return 'borrower';
  throw new LoanError('You are not part of this loan.');
}

function nameFor(loan: Loan, profileId: string): string {
  return profileId === loan.lenderId ? loan.lenderName : loan.borrowerName;
}

export function acknowledgeLoan(loan: Loan, by: string, now: number): LoanEvent {
  const r = role(loan, by);
  if (r === 'lender') {
    if (loan.lenderAck) throw new LoanError('Already acknowledged.');
    loan.lenderAck = true;
  } else {
    if (loan.borrowerAck) throw new LoanError('Already acknowledged.');
    loan.borrowerAck = true;
  }
  const ev = { at: now, by, type: 'acknowledged', text: `${nameFor(loan, by)} acknowledged the loan.` };
  loan.events.push(ev);
  return ev;
}

export function recordRepayment(
  loan: Loan,
  by: string,
  input: { id: string; amount: number; date: string; note?: string },
  now: number,
): LoanEvent {
  const r = role(loan, by);
  const f = figures(loan);
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new LoanError('Repayment must be more than zero.');
  if (input.amount > f.outstanding - f.pending)
    throw new LoanError(`That is more than the ${formatMoney(f.outstanding - f.pending, loan.currency)} still owed.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new LoanError('Repayment date must be a valid date.');
  const rep: Repayment = {
    id: input.id,
    amount: input.amount,
    date: input.date,
    recordedBy: by,
    confirmed: r === 'lender',
    borrowerAck: r === 'borrower',
    note: (input.note ?? '').slice(0, 200),
    at: now,
  };
  loan.repayments.push(rep);
  const ev = {
    at: now,
    by,
    type: 'repayment',
    amount: input.amount,
    text:
      r === 'lender'
        ? `${loan.lenderName} recorded receiving ${formatMoney(input.amount, loan.currency)} from ${loan.borrowerName}.`
        : `${loan.borrowerName} recorded paying ${formatMoney(input.amount, loan.currency)}. Waiting for ${loan.lenderName} to confirm.`,
  };
  loan.events.push(ev);
  return ev;
}

export function confirmRepayment(loan: Loan, by: string, repaymentId: string, now: number): LoanEvent {
  const r = role(loan, by);
  const rep = loan.repayments.find((x) => x.id === repaymentId);
  if (!rep) throw new LoanError('Repayment not found.');
  let text: string;
  if (r === 'lender') {
    if (rep.confirmed) throw new LoanError('Already confirmed.');
    rep.confirmed = true;
    text = `${loan.lenderName} confirmed receiving ${formatMoney(rep.amount, loan.currency)}.`;
  } else {
    if (rep.borrowerAck) throw new LoanError('Already acknowledged.');
    rep.borrowerAck = true;
    text = `${loan.borrowerName} acknowledged the repayment of ${formatMoney(rep.amount, loan.currency)}.`;
  }
  const ev = { at: now, by, type: 'repayment_confirmed', amount: rep.amount, text };
  loan.events.push(ev);
  return ev;
}

export function rejectRepayment(loan: Loan, by: string, repaymentId: string, now: number): LoanEvent {
  if (role(loan, by) !== 'lender') throw new LoanError('Only the lender can reject a repayment.');
  const idx = loan.repayments.findIndex((x) => x.id === repaymentId);
  if (idx < 0) throw new LoanError('Repayment not found.');
  const rep = loan.repayments[idx];
  if (rep.confirmed) throw new LoanError('A confirmed repayment cannot be rejected.');
  loan.repayments.splice(idx, 1);
  const ev = { at: now, by, type: 'repayment_rejected', amount: rep.amount, text: `${loan.lenderName} did not confirm the ${formatMoney(rep.amount, loan.currency)} repayment.` };
  loan.events.push(ev);
  return ev;
}
