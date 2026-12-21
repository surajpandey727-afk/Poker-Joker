import { Check, HandCoins, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { money, today } from '../lib/format';
import { getProfile, profileAuth } from '../lib/identity';
import { go } from '../lib/router';
import { Sheet, Stat, TopBar, useToast } from '../components/ui';

type LoanView = any;

/** Same formula as the server, for the live preview only. The server's figures are the record. */
function previewInterest(principal: number, ratePct: number): number {
  const minor = Math.round(principal * 100);
  const bp = Math.round(ratePct * 100);
  return Math.floor((minor * bp + 5000) / 10000);
}

export function Loans() {
  const toast = useToast();
  const [loans, setLoans] = useState<LoanView[] | null>(null);
  const [creating, setCreating] = useState(false);

  const load = () =>
    api
      .get({ action: 'loans', ...profileAuth() })
      .then((r) => setLoans(r.loans))
      .catch((e) => toast(e instanceof ApiError ? e.message : 'Could not load loans.', 'error'));
  useEffect(() => {
    load();
  }, []);

  const lent = (loans ?? []).filter((l) => l.myRole === 'lender');
  const borrowed = (loans ?? []).filter((l) => l.myRole === 'borrower');
  const owedToMe = lent.reduce((s, l) => s + l.figures.outstanding, 0);
  const iOwe = borrowed.reduce((s, l) => s + l.figures.outstanding, 0);
  const cur = loans?.[0]?.currency ?? '£';

  return (
    <div className="min-h-full">
      <TopBar title="Loans" onBack={() => go('')} />
      <div className="mx-auto grid max-w-xl gap-5 px-4 pb-16">
        <p className="text-base text-ivory/75">
          Keep track of money lent between players. This is a record and calculator only: it never moves money and is completely separate from poker chips.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Owed to you" value={money(owedToMe, cur)} tone="green" />
          <Stat label="You owe" value={money(iOwe, cur)} tone="red" />
        </div>
        <button className="btn btn-gold !min-h-[64px] !text-lg" onClick={() => setCreating(true)}>
          <Plus /> RECORD A NEW LOAN
        </button>
        {loans === null ? (
          <div className="text-mute">Loading…</div>
        ) : loans.length === 0 ? (
          <div className="inset rounded-2xl p-5 text-mute">No loans recorded yet.</div>
        ) : (
          <div className="grid gap-3">
            {loans.map((l) => (
              <LoanRow key={l.id} l={l} />
            ))}
          </div>
        )}
      </div>
      <Sheet open={creating} onClose={() => setCreating(false)} title="New loan">
        <NewLoan
          onCreated={(l) => {
            setCreating(false);
            toast('Loan recorded. The other person can now see it.', 'success');
            go(`loans/${l.id}`);
          }}
        />
      </Sheet>
    </div>
  );
}

function LoanRow({ l }: { l: LoanView }) {
  const f = l.figures;
  const status = f.status === 'repaid' ? 'Repaid' : f.status === 'awaiting_acknowledgement' ? 'Awaiting acknowledgement' : 'Active';
  return (
    <button onClick={() => go(`loans/${l.id}`)} className="raised flex items-center gap-3 rounded-2xl px-4 py-4 text-left">
      <HandCoins className="shrink-0 text-gold" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-lg font-semibold">{l.myRole === 'lender' ? `You lent ${l.borrowerName}` : `You borrowed from ${l.lenderName}`}</div>
        <div className="text-sm text-mute">
          {money(l.principal, l.currency)} at {l.rateBp / 100}% · {status}
        </div>
      </div>
      <div className="text-right">
        <div className="label !text-[0.65rem]">Left to pay</div>
        <div className={`num text-lg font-bold ${f.outstanding === 0 ? 'text-mute' : l.myRole === 'lender' ? 'text-[#6fd6a6]' : 'text-[#ff8b92]'}`}>{money(f.outstanding, l.currency)}</div>
      </div>
    </button>
  );
}

function NewLoan({ onCreated }: { onCreated: (l: LoanView) => void }) {
  const toast = useToast();
  const [contacts, setContacts] = useState<{ profileId: string; name: string; table: string }[] | null>(null);
  const [who, setWho] = useState<string>('');
  const [direction, setDirection] = useState<'lent' | 'borrowed'>('lent');
  const [principal, setPrincipal] = useState('');
  const [rate, setRate] = useState('10');
  const [date, setDate] = useState(today());
  const [currency, setCurrency] = useState('£');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get({ action: 'contacts', ...profileAuth() })
      .then((r) => setContacts(r.contacts))
      .catch(() => setContacts([]));
  }, []);

  const p = Number(principal);
  const r = Number(rate);
  const validP = principal !== '' && p > 0 && /^\d+(\.\d{1,2})?$/.test(principal);
  const validR = rate !== '' && r >= 0 && /^\d+(\.\d{1,2})?$/.test(rate);
  const interest = validP && validR ? previewInterest(p, r) : 0;
  const principalMinor = validP ? Math.round(p * 100) : 0;
  const person = contacts?.find((c) => c.profileId === who);

  async function submit() {
    if (!person) return toast('Choose the other person.', 'error');
    if (!validP) return toast('Enter the amount, for example 500 or 25.50.', 'error');
    if (!validR) return toast('Enter the interest, for example 10 or 2.5.', 'error');
    setBusy(true);
    try {
      const res = await api.post({
        action: 'loanCreate',
        ...profileAuth(),
        counterpartyId: person.profileId,
        counterpartyName: person.name,
        myName: getProfile().name || 'Me',
        direction,
        principal: p,
        ratePct: r,
        loanDate: date,
        currency,
        notes,
      });
      onCreated(res.loan);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not save.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setDirection('lent')} className={`h-14 rounded-xl text-base font-bold ${direction === 'lent' ? 'btn-gold' : 'raised text-ivory'}`}>
          I lent money
        </button>
        <button onClick={() => setDirection('borrowed')} className={`h-14 rounded-xl text-base font-bold ${direction === 'borrowed' ? 'btn-gold' : 'raised text-ivory'}`}>
          I borrowed money
        </button>
      </div>
      <div>
        <div className="label mb-2">{direction === 'lent' ? 'Borrower' : 'Lender'}</div>
        {contacts === null ? (
          <div className="text-mute">Loading people…</div>
        ) : contacts.length === 0 ? (
          <div className="inset rounded-xl p-4 text-mute">You can record loans with people you have played with. Join a table together first.</div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {contacts.map((c) => (
              <button key={c.profileId} onClick={() => setWho(c.profileId)} className={`min-h-12 rounded-xl px-2 py-2 text-left ${who === c.profileId ? 'btn-gold' : 'raised text-ivory'}`}>
                <div className="truncate font-bold">{c.name}</div>
                <div className={`truncate text-xs ${who === c.profileId ? 'text-ink/70' : 'text-mute'}`}>{c.table}</div>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <label>
          <div className="label mb-2">Amount borrowed</div>
          <input className="field num !text-xl font-bold" inputMode="decimal" value={principal} onChange={(e) => setPrincipal(e.target.value.replace(/[^\d.]/g, ''))} placeholder="500" />
        </label>
        <label>
          <div className="label mb-2">Currency</div>
          <select className="field !w-24" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option>£</option>
            <option>$</option>
            <option>€</option>
            <option>₹</option>
          </select>
        </label>
      </div>
      <label>
        <div className="label mb-2">Interest (%), agreed by the lender</div>
        <input className="field num !text-xl font-bold" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ''))} />
        <div className="mt-1.5 text-sm text-mute">Simple interest, added once to the amount borrowed. It does not grow over time.</div>
      </label>
      <label>
        <div className="label mb-2">Loan date</div>
        <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label>
        <div className="label mb-2">Notes (optional)</div>
        <input className="field" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Pay back by end of month" />
      </label>
      <div className="inset grid grid-cols-2 gap-y-1.5 rounded-2xl p-4 text-base">
        <div className="text-mute">Amount borrowed</div>
        <div className="num text-right font-bold">{money(principalMinor, currency)}</div>
        <div className="text-mute">Interest ({validR ? r : 0}%)</div>
        <div className="num text-right font-bold">{money(interest, currency)}</div>
        <div className="border-t border-white/10 pt-1.5 font-semibold">Total to pay back</div>
        <div className="num border-t border-white/10 pt-1.5 text-right text-xl font-extrabold text-gold">{money(principalMinor + interest, currency)}</div>
      </div>
      <button className="btn btn-gold !min-h-[60px]" disabled={busy || !person} onClick={submit}>
        {busy ? 'Saving…' : 'Save loan'}
      </button>
    </div>
  );
}

export function LoanDetail({ id }: { id: string }) {
  const toast = useToast();
  const [loan, setLoan] = useState<LoanView | null>(null);
  const [amountText, setAmountText] = useState('');
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get({ action: 'loans', ...profileAuth() })
      .then((r) => setLoan(r.loans.find((l: LoanView) => l.id === id) ?? null))
      .catch((e) => toast(e instanceof ApiError ? e.message : 'Could not load.', 'error'));
  }, [id]);

  async function call(action: string, extra: Record<string, unknown> = {}, ok?: string) {
    setBusy(true);
    try {
      const r = await api.post({ action, ...profileAuth(), loanId: id, ...extra });
      setLoan(r.loan);
      if (ok) toast(ok, 'success');
      return true;
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not save.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!loan) {
    return (
      <div className="min-h-full">
        <TopBar title="Loan" onBack={() => go('loans')} />
        <div className="p-8 text-center text-mute">Loading…</div>
      </div>
    );
  }
  const f = loan.figures;
  const c = loan.currency;
  const isLender = loan.myRole === 'lender';
  const myAck = isLender ? loan.lenderAck : loan.borrowerAck;
  const available = f.outstanding - f.pending;

  return (
    <div className="min-h-full">
      <TopBar title={isLender ? `Loan to ${loan.borrowerName}` : `Loan from ${loan.lenderName}`} onBack={() => go('loans')} />
      <div className="mx-auto grid max-w-xl gap-5 px-4 pb-16">
        {!myAck && (
          <div className="rounded-2xl border border-gold/50 bg-[#1d1910] p-4">
            <div className="font-semibold">{isLender ? loan.borrowerName : loan.lenderName} recorded this loan. Please check the details.</div>
            <button className="btn btn-gold mt-3 w-full" disabled={busy} onClick={() => call('loanAck', {}, 'Thanks. Loan acknowledged.')}>
              <Check /> I agree, acknowledge loan
            </button>
          </div>
        )}
        <div className="surface p-5">
          <div className="label">Left to pay</div>
          <div className={`num font-display text-5xl font-bold ${f.outstanding === 0 ? 'text-[#6fd6a6]' : 'text-gold'}`}>{money(f.outstanding, c)}</div>
          {f.outstanding === 0 && <div className="mt-1 font-semibold text-[#6fd6a6]">Fully repaid</div>}
          <div className="mt-4 grid grid-cols-2 gap-y-1.5 text-base">
            <div className="text-mute">Lender</div>
            <div className="text-right font-semibold">{loan.lenderName}</div>
            <div className="text-mute">Borrower</div>
            <div className="text-right font-semibold">{loan.borrowerName}</div>
            <div className="text-mute">Loan date</div>
            <div className="text-right">{new Date(loan.loanDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
            <div className="mt-2 text-mute">Principal</div>
            <div className="num mt-2 text-right font-bold">{money(f.principal, c)}</div>
            <div className="text-mute">Interest ({loan.rateBp / 100}%, simple)</div>
            <div className="num text-right font-bold">{money(f.interest, c)}</div>
            <div className="font-semibold">Total due</div>
            <div className="num text-right font-extrabold">{money(f.totalDue, c)}</div>
            <div className="text-mute">Repaid so far</div>
            <div className="num text-right font-bold text-[#6fd6a6]">−{money(f.repaid, c)}</div>
            {f.pending > 0 && (
              <>
                <div className="text-mute">Waiting for lender to confirm</div>
                <div className="num text-right font-bold text-mute">{money(f.pending, c)}</div>
              </>
            )}
            <div className="border-t border-white/10 pt-1.5 font-semibold">Remaining</div>
            <div className="num border-t border-white/10 pt-1.5 text-right text-xl font-extrabold text-gold">{money(f.outstanding, c)}</div>
          </div>
          {loan.notes && <div className="inset mt-4 rounded-xl p-3 text-sm text-ivory/80">{loan.notes}</div>}
        </div>

        {available > 0 && (
          <div className="surface p-5">
            <h2 className="font-display text-2xl font-semibold">{isLender ? 'Record money received' : 'Record a repayment'}</h2>
            <p className="mt-1 text-sm text-mute">{isLender ? 'Counts straight away.' : `${loan.lenderName} will be asked to confirm they received it.`}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <input className="field num !text-xl font-bold" inputMode="decimal" placeholder="Amount" value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^\d.]/g, ''))} aria-label="Repayment amount" />
              <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Repayment date" />
            </div>
            <button className="mt-2 text-sm font-semibold text-gold" onClick={() => setAmountText((available / 100).toFixed(2))}>
              Fill in everything left: {money(available, c)}
            </button>
            <button
              className="btn btn-gold mt-3 w-full"
              disabled={busy || !amountText || Number(amountText) <= 0}
              onClick={async () => {
                if (await call('loanRepay', { amount: Number(amountText), date }, isLender ? 'Repayment recorded.' : 'Sent for confirmation.')) setAmountText('');
              }}
            >
              Save repayment
            </button>
          </div>
        )}

        <section>
          <h2 className="label mb-2">Repayments</h2>
          {loan.repayments.length === 0 ? (
            <div className="inset rounded-xl p-4 text-mute">None yet.</div>
          ) : (
            <div className="grid gap-2">
              {[...loan.repayments].reverse().map((r: any) => (
                <div key={r.id} className="raised rounded-xl p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="num text-lg font-bold">{money(r.amount, c)}</div>
                      <div className="text-sm text-mute">
                        {new Date(r.date).toLocaleDateString('en-GB')} · {r.confirmed ? 'Confirmed by lender' : 'Waiting for lender'}
                        {r.borrowerAck ? ' · Acknowledged by borrower' : ''}
                      </div>
                    </div>
                  </div>
                  {isLender && !r.confirmed && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button className="btn btn-dark raised !min-h-[46px]" disabled={busy} onClick={() => call('loanRejectRepayment', { repaymentId: r.id }, 'Marked as not received.')}>
                        Not received
                      </button>
                      <button className="btn btn-gold !min-h-[46px]" disabled={busy} onClick={() => call('loanConfirmRepayment', { repaymentId: r.id }, 'Repayment confirmed.')}>
                        Confirm received
                      </button>
                    </div>
                  )}
                  {!isLender && r.confirmed && !r.borrowerAck && (
                    <button className="btn btn-dark raised mt-2 w-full !min-h-[46px]" disabled={busy} onClick={() => call('loanConfirmRepayment', { repaymentId: r.id }, 'Acknowledged.')}>
                      Acknowledge this repayment
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="label mb-2">Audit log</h2>
          <div className="inset rounded-xl p-3">
            {[...loan.events].reverse().map((e: any, i: number) => (
              <div key={i} className="border-b border-white/5 py-2 text-sm last:border-0">
                <div className="text-ivory/90">{e.text}</div>
                <div className="text-xs text-mute">{new Date(e.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
