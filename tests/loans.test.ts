import { describe, expect, it } from 'vitest';
import { createLoan, figures, formatMoney, percentToBp, recordRepayment, simpleInterest, toMinor, confirmRepayment } from '../src/engine/loans';

const base = { id: 'L1', lenderId: 'a', lenderName: 'Ann', borrowerId: 'b', borrowerName: 'Ben', currency: '£', loanDate: '2026-12-21', notes: '', createdBy: 'a', now: 0 };

describe('R: simple interest', () => {
  it('£500 at 10% is £50 interest, £550 due', () => {
    const loan = createLoan({ ...base, principal: toMinor(500), rateBp: percentToBp(10) });
    expect(figures(loan)).toMatchObject({ principal: 50000, interest: 5000, totalDue: 55000, outstanding: 55000 });
    expect(formatMoney(55000, '£')).toBe('£550.00');
  });
  it('handles decimals and rounds to the nearest penny', () => {
    expect(simpleInterest(toMinor(333.33), percentToBp(7.5))).toBe(2500); // 24.99975 -> £25.00
    expect(simpleInterest(toMinor(100), percentToBp(0))).toBe(0);
    expect(simpleInterest(toMinor(1234.56), percentToBp(12.25))).toBe(15123); // 151.2336
    expect(() => percentToBp(-1)).toThrow();
    expect(() => toMinor(0)).toThrow();
    expect(() => toMinor(1.234)).toThrow();
  });
  it('never adds time-based interest', () => {
    const loan = createLoan({ ...base, principal: 50000, rateBp: 1000 });
    expect(figures(loan).totalDue).toBe(55000);
    loan.loanDate = '2020-01-01';
    expect(figures(loan).totalDue).toBe(55000);
  });
});

describe('S: partial and full repayment', () => {
  it('tracks multiple repayments down to zero', () => {
    const loan = createLoan({ ...base, principal: 50000, rateBp: 1000 });
    recordRepayment(loan, 'a', { id: 'r1', amount: 20000, date: '2026-12-22' }, 1);
    expect(figures(loan).outstanding).toBe(35000);
    const ev = recordRepayment(loan, 'b', { id: 'r2', amount: 10000, date: '2026-12-23' }, 2);
    expect(ev.text).toMatch(/Waiting/);
    expect(figures(loan)).toMatchObject({ outstanding: 35000, pending: 10000 });
    confirmRepayment(loan, 'a', 'r2', 3);
    expect(figures(loan).outstanding).toBe(25000);
    expect(() => recordRepayment(loan, 'a', { id: 'r3', amount: 25001, date: '2026-12-24' }, 4)).toThrow(/more than/);
    recordRepayment(loan, 'a', { id: 'r3', amount: 25000, date: '2026-12-24' }, 4);
    expect(figures(loan)).toMatchObject({ outstanding: 0, status: 'repaid' });
    expect(loan.events.length).toBe(5);
  });
});
