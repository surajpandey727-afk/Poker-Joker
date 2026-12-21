import { beforeEach, describe, expect, it } from 'vitest';
import { randomInt } from 'node:crypto';
import { handle, type Env } from '../src/backend/api';
import { MemoryStore } from '../src/backend/store';

let store: MemoryStore;
let clock: number;
const env: Env = { now: () => clock, randInt: (n) => randomInt(n) };
const call = (req: any) => handle(req, store, env);
const device = (n: number) => ({ profileId: `device-${n}-abcdef`, secret: `secret-for-device-${n}-xyz` });

function ok(r: any) {
  if (!r.ok) throw new Error(r.error + ' ' + (r.detail ?? ''));
  return r;
}

beforeEach(() => {
  store = new MemoryStore();
  clock = 1_700_000_000_000;
});

function setup(n: number, config: any = {}) {
  const created = ok(call({ action: 'createTable', ...device(0), name: 'Alice', config: { name: 'Friday', startingChips: 1000, smallBlind: 10, bigBlind: 20, ...config } }));
  const seats = [{ token: created.token, id: created.playerId, seatPin: created.seatPin }];
  const names = ['Alice', 'Bob', 'Cara', 'Dev', 'Eve', 'Finn', 'Gus', 'Hana'];
  for (let i = 1; i < n; i++) {
    const r = ok(call({ action: 'joinTable', ...device(i), code: created.code, name: names[i], pin: config.pin }));
    seats.push({ token: r.token, id: r.playerId, seatPin: r.seatPin });
  }
  return { code: created.code as string, seats };
}

describe('tables and joining', () => {
  it('creates a six-character code and lets players join and see seats', () => {
    const { code, seats } = setup(3);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    const info = ok(call({ action: 'tableInfo', code }));
    expect(info.seats.filter((s: any) => s.name).map((s: any) => s.name)).toEqual(['Alice', 'Bob', 'Cara']);
    expect(seats.every((s) => s.token.length === 32)).toBe(true);
  });

  it('enforces the table PIN, unique nicknames and the 8-seat limit', () => {
    const { code } = setup(2, { pin: '4321' });
    expect(call({ action: 'joinTable', ...device(5), code, name: 'Zed', pin: '0000' }).code).toBe('pin');
    expect(call({ action: 'joinTable', ...device(5), code, name: 'bob', pin: '4321' }).code).toBe('name_taken');
    const t = setup(8);
    expect(call({ action: 'joinTable', ...device(9), code: t.code, name: 'Ninth' }).code).toBe('full');
  });

  it('the same device rejoining gets its existing seat back, never a second seat (T: reconnection)', () => {
    const { code, seats } = setup(2);
    const again = ok(call({ action: 'joinTable', ...device(1), code, name: 'Bobby' }));
    expect(again.playerId).toBe(seats[1].id);
    expect(again.reconnected).toBe(true);
    const st = ok(call({ action: 'state', code, token: again.token }));
    expect(st.state.players).toHaveLength(2);
  });

  it('a player can move to a new phone with their seat PIN, and the old phone is signed out', () => {
    const { code, seats } = setup(2);
    expect(call({ action: 'reclaimSeat', ...device(7), code, name: 'Bob', seatPin: '0000' }).ok).toBe(false);
    const r = ok(call({ action: 'reclaimSeat', ...device(7), code, name: 'Bob', seatPin: seats[1].seatPin }));
    expect(r.playerId).toBe(seats[1].id);
    expect(call({ action: 'pause', code, token: seats[1].token }).code).toBe('auth');
  });
});

describe('security', () => {
  it('rejects actions without a valid seat token and hides other players’ cards', () => {
    const { code, seats } = setup(3);
    ok(call({ action: 'start', code, token: seats[0].token }));
    const st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    const toAct = st.hand.toAct;
    expect(call({ action: 'act', code, token: 'forged-token', move: { type: 'fold' } }).code).toBe('auth');
    // A player cannot act for someone else (tokens map to exactly one seat).
    const other = seats.find((s) => s.id !== toAct)!;
    expect(call({ action: 'act', code, token: other.token, move: { type: 'fold' } }).code).toBe('not_your_turn');
    // Each player sees only their own two cards; the deck is never sent.
    for (const s of seats) {
      const v = ok(call({ action: 'state', code, token: s.token })).state;
      expect(v.hand.myCards).toHaveLength(2);
      expect(JSON.stringify(v)).not.toContain('"deck"');
      expect(JSON.stringify(v)).not.toContain('"hole"');
    }
    const spectator = ok(call({ action: 'state', code })).state;
    expect(spectator.hand.myCards).toHaveLength(0);
  });

  it('players cannot change their own balance: adjustments need approval from others', () => {
    const { code, seats } = setup(3);
    ok(call({ action: 'propose', code, token: seats[1].token, type: 'adjustment', targetId: seats[1].id, amount: 500 }));
    let st = ok(call({ action: 'state', code, token: seats[1].token })).state;
    expect(st.players[1].stack).toBe(1000);
    const pid = st.proposals[0].id;
    expect(call({ action: 'vote', code, token: seats[1].token, proposalId: pid, approve: true }).error).toMatch(/own/);
    ok(call({ action: 'vote', code, token: seats[0].token, proposalId: pid, approve: true }));
    st = ok(call({ action: 'state', code, token: seats[1].token })).state;
    expect(st.players[1].stack).toBe(1000); // needs 2 of 2 other players
    ok(call({ action: 'vote', code, token: seats[2].token, proposalId: pid, approve: true }));
    st = ok(call({ action: 'state', code, token: seats[1].token })).state;
    expect(st.players[1].stack).toBe(1500);
    expect(st.chipsIssued).toBe(3500);
    const ledger = ok(call({ action: 'ledger', code, token: seats[0].token })).rows;
    expect(ledger.some((r: any) => r.type === 'adjustment' && r.amount === 500)).toBe(true);
  });
});

describe('P: simultaneous and duplicate actions', () => {
  it('applies a repeated action id only once', () => {
    const { code, seats } = setup(2);
    ok(call({ action: 'start', code, token: seats[0].token, actionId: 'start-1' }));
    const st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    const actor = seats.find((s) => s.id === st.hand.toAct)!;
    const first = ok(call({ action: 'act', code, token: actor.token, actionId: 'a1', v: st.version, move: { type: 'raise', amount: 100 } }));
    const dup = ok(call({ action: 'act', code, token: actor.token, actionId: 'a1', v: st.version, move: { type: 'raise', amount: 100 } }));
    expect(dup.duplicate).toBe(true);
    expect(dup.state.version).toBe(first.state.version);
    const again = ok(call({ action: 'start', code, token: seats[1].token, actionId: 'start-1' }));
    expect(again.duplicate).toBe(true);
  });

  it('rejects a second tap based on an out-of-date view of the table', () => {
    const { code, seats } = setup(3);
    const v0 = ok(call({ action: 'state', code, token: seats[0].token })).state.version;
    // Two players press "Deal" at the same moment with the same view.
    const a = call({ action: 'start', code, token: seats[0].token, actionId: 'x', v: v0 });
    const b = call({ action: 'start', code, token: seats[1].token, actionId: 'y', v: v0 });
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(false);
    expect(b.code).toBe('stale');
    const st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    expect(st.handCount).toBe(1);
  });

  it('returns a cheap "no change" answer when the version is current', () => {
    const { code, seats } = setup(2);
    const v = ok(call({ action: 'state', code, token: seats[0].token })).state.version;
    const r = ok(call({ action: 'state', code, token: seats[0].token, v }));
    expect(r.same).toBe(true);
    expect(r.state).toBeUndefined();
  });
});

describe('T: several devices see the same state', () => {
  it('every device sees identical balances, pot and turn after each action', () => {
    const { code, seats } = setup(4);
    ok(call({ action: 'start', code, token: seats[2].token }));
    for (let step = 0; step < 6; step++) {
      const views = seats.map((s) => ok(call({ action: 'state', code, token: s.token })).state);
      const fingerprint = (v: any) => JSON.stringify([v.version, v.hand.pot, v.hand.toAct, v.players.map((p: any) => [p.stack, p.streetBet, p.status])]);
      expect(new Set(views.map(fingerprint)).size).toBe(1);
      const toAct = views[0].hand.toAct;
      if (!toAct) break;
      const s = seats.find((x) => x.id === toAct)!;
      const legal = views[seats.indexOf(s)].me.legal;
      ok(call({ action: 'act', code, token: s.token, v: views[0].version, move: legal.canCheck ? { type: 'check' } : { type: 'call' } }));
    }
  });
});

describe('O: connection status and grace period', () => {
  it('marks players disconnected and skips them after the grace period, keeping their chips', () => {
    const { code, seats } = setup(3, { graceSeconds: 60 });
    for (const s of seats) ok(call({ action: 'state', code, token: s.token }));
    clock += 30_000;
    ok(call({ action: 'state', code, token: seats[0].token }));
    ok(call({ action: 'state', code, token: seats[1].token }));
    let st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    expect(st.players[2].status).toBe('disconnected');
    clock += 60_000;
    ok(call({ action: 'state', code, token: seats[1].token }));
    ok(call({ action: 'start', code, token: seats[0].token }));
    st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    expect(st.hand.order).toHaveLength(2);
    expect(st.players[2].stack).toBe(1000);
    // Cara comes back and is dealt into the next hand.
    ok(call({ action: 'state', code, token: seats[2].token }));
    const back = ok(call({ action: 'state', code, token: seats[0].token })).state;
    expect(back.players[2].connected).toBe(true);
  });
});

describe('session management', () => {
  it('ending the session needs a majority, not just the creator', () => {
    const { code, seats } = setup(4);
    ok(call({ action: 'propose', code, token: seats[0].token, type: 'end_session' }));
    let st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    expect(st.phase).toBe('lobby');
    ok(call({ action: 'vote', code, token: seats[1].token, proposalId: st.proposals[0].id, approve: true }));
    st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    expect(st.phase).toBe('lobby'); // 2 of 4 is not a majority
    ok(call({ action: 'vote', code, token: seats[2].token, proposalId: st.proposals[0].id, approve: true }));
    st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    expect(st.phase).toBe('ended');
    expect(call({ action: 'start', code, token: seats[0].token }).ok).toBe(false);
    expect(ok(call({ action: 'summary', code })).state.players).toHaveLength(4);
  });

  it('pausing blocks betting until someone resumes', () => {
    const { code, seats } = setup(2);
    ok(call({ action: 'start', code, token: seats[0].token }));
    ok(call({ action: 'pause', code, token: seats[1].token }));
    const st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    const actor = seats.find((s) => s.id === st.hand.toAct)!;
    expect(call({ action: 'act', code, token: actor.token, move: { type: 'fold' } }).error).toMatch(/paused/);
    ok(call({ action: 'resume', code, token: seats[0].token }));
    ok(call({ action: 'act', code, token: actor.token, move: { type: 'fold' } }));
  });

  it('a player cannot leave mid-hand, but keeps their chips when they leave between hands', () => {
    const { code, seats } = setup(2);
    ok(call({ action: 'start', code, token: seats[0].token }));
    expect(call({ action: 'leave', code, token: seats[0].token }).ok).toBe(false);
    const st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    const actor = seats.find((s) => s.id === st.hand.toAct)!;
    ok(call({ action: 'act', code, token: actor.token, move: { type: 'fold' } }));
    ok(call({ action: 'leave', code, token: actor.token }));
    const after = ok(call({ action: 'state', code, token: seats[0].token })).state;
    const p = after.players.find((x: any) => x.id === actor.id);
    expect(p.status).toBe('left');
    expect(p.stack).toBeGreaterThan(0);
  });
});

describe('ledger', () => {
  it('records every chip movement and reconciles to the balances', () => {
    const { code, seats } = setup(3);
    ok(call({ action: 'start', code, token: seats[0].token }));
    for (let i = 0; i < 20; i++) {
      const st = ok(call({ action: 'state', code, token: seats[0].token })).state;
      if (!st.hand.toAct) break;
      const s = seats.find((x) => x.id === st.hand.toAct)!;
      const legal = ok(call({ action: 'state', code, token: s.token })).state.me.legal;
      ok(call({ action: 'act', code, token: s.token, move: legal.canRaise && i === 0 ? { type: 'raise', amount: legal.minTo } : legal.canCheck ? { type: 'check' } : { type: 'call' } }));
    }
    const rows = ok(call({ action: 'ledger', code, token: seats[0].token })).rows;
    const st = ok(call({ action: 'state', code, token: seats[0].token })).state;
    for (const p of st.players) {
      const sum = rows.filter((r: any) => r.playerId === p.id).reduce((a: number, r: any) => a + r.amount, 0);
      expect(sum).toBe(p.stack);
    }
  });
});

describe('loans via the API', () => {
  it('lets two people who played together record a loan and repayments', () => {
    setup(2);
    const contacts = ok(call({ action: 'contacts', ...device(0) })).contacts;
    expect(contacts.map((c: any) => c.name)).toEqual(['Bob']);
    const { loan } = ok(call({ action: 'loanCreate', ...device(0), counterpartyId: contacts[0].profileId, direction: 'lent', principal: 500, ratePct: 10, loanDate: '2026-12-21', currency: '£', myName: 'Alice', counterpartyName: 'Bob' }));
    expect(loan.figures).toMatchObject({ principal: 50000, interest: 5000, totalDue: 55000, outstanding: 55000, status: 'awaiting_acknowledgement' });
    const bobLoans = ok(call({ action: 'loans', ...device(1) })).loans;
    expect(bobLoans[0].myRole).toBe('borrower');
    ok(call({ action: 'loanAck', ...device(1), loanId: loan.id }));
    // Borrower reports paying £200: pending until the lender confirms.
    let r = ok(call({ action: 'loanRepay', ...device(1), loanId: loan.id, amount: 200, date: '2026-12-22' }));
    expect(r.loan.figures.outstanding).toBe(55000);
    r = ok(call({ action: 'loanConfirmRepayment', ...device(0), loanId: loan.id, repaymentId: r.loan.repayments[0].id }));
    expect(r.loan.figures.outstanding).toBe(35000);
    expect(call({ action: 'loanRepay', ...device(0), loanId: loan.id, amount: 400, date: '2026-12-23' }).ok).toBe(false);
    r = ok(call({ action: 'loanRepay', ...device(0), loanId: loan.id, amount: 350, date: '2026-12-23' }));
    expect(r.loan.figures.status).toBe('repaid');
    // A stranger cannot see or touch it.
    expect(ok(call({ action: 'loans', ...device(5) })).loans).toHaveLength(0);
    expect(call({ action: 'loanAck', ...device(5), loanId: loan.id }).ok).toBe(false);
    expect(store.logs.LoanEvents.length).toBe(5);
  });

  it('refuses loans with someone you never played with, and wrong device secrets', () => {
    setup(2);
    call({ action: 'loans', ...device(6) });
    expect(call({ action: 'loanCreate', ...device(0), counterpartyId: device(6).profileId, principal: 5, ratePct: 0, loanDate: '2026-12-21' }).ok).toBe(false);
    expect(call({ action: 'loans', profileId: device(0).profileId, secret: 'wrong-secret-0000000' }).code).toBe('auth');
  });
});
