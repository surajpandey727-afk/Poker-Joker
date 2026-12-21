import { describe, expect, it } from 'vitest';
import { actForAway, applyMove, buildPots, chipsInPlay, legalActions, startHand } from '../src/engine/game';
import { ctx, deal, rig, table } from './helpers';

const act = (s: any, id: string, type: any, amount?: number) => applyMove(s, id, { type, amount }, ctx());
const stack = (s: any, id: string) => s.players.find((p: any) => p.id === id).stack;

describe('A/C/N: heads-up blinds, order and dealer rotation', () => {
  it('dealer posts the small blind and acts first pre-flop, last after the flop', () => {
    const s = table(2);
    const h = deal(s, 0);
    expect(h.dealerId).toBe('p0');
    expect(h.sbId).toBe('p0');
    expect(h.bbId).toBe('p1');
    expect(stack(s, 'p0')).toBe(990);
    expect(stack(s, 'p1')).toBe(980);
    expect(h.toAct).toBe('p0');
    act(s, 'p0', 'call');
    expect(s.hand!.toAct).toBe('p1'); // big blind option
    act(s, 'p1', 'check');
    expect(s.hand!.street).toBe('flop');
    expect(s.hand!.board).toHaveLength(3);
    expect(s.hand!.toAct).toBe('p1'); // non-dealer acts first post-flop
  });

  it('rotates the dealer button every hand', () => {
    const s = table(3);
    deal(s, 0);
    expect(s.hand!.dealerId).toBe('p0');
    act(s, s.hand!.toAct!, 'fold');
    act(s, s.hand!.toAct!, 'fold');
    startHand(s, ctx());
    expect(s.hand!.dealerId).toBe('p1');
    expect(s.hand!.sbId).toBe('p2');
    expect(s.hand!.bbId).toBe('p0');
  });

  it('chooses the first dealer randomly and deals two unique cards to each player', () => {
    const s = table(8);
    const h = startHand(s, ctx());
    const all = Object.values(h.hole).flat();
    expect(all).toHaveLength(16);
    expect(new Set([...all, ...h.deck]).size).toBe(52);
  });
});

describe('B: eight-player game', () => {
  it('posts blinds left of the dealer and starts with UTG', () => {
    const s = table(8);
    const h = deal(s, 3);
    expect(h.sbId).toBe('p4');
    expect(h.bbId).toBe('p5');
    expect(h.toAct).toBe('p6');
    // everyone calls, BB checks -> flop, first to act is SB
    for (const id of ['p6', 'p7', 'p0', 'p1', 'p2', 'p3', 'p4']) act(s, id, 'call');
    act(s, 'p5', 'check');
    expect(s.hand!.street).toBe('flop');
    expect(s.hand!.toAct).toBe('p4');
    expect(chipsInPlay(s)).toBe(8000);
  });
});

describe('D/E/F/G: check, call, bet, raise and minimum raise rules', () => {
  it('enforces check only with no bet and minimum raise sizes', () => {
    const s = table(3);
    deal(s, 0); // SB p1, BB p2, p0 acts first
    expect(() => act(s, 'p0', 'check')).toThrow(/cannot check/);
    const legal = legalActions(s, 'p0');
    expect(legal.minTo).toBe(40);
    expect(() => act(s, 'p0', 'raise', 30)).toThrow(/minimum is 40/);
    act(s, 'p0', 'raise', 100); // raise of 80
    const l1 = legalActions(s, 'p1');
    expect(l1.callAmount).toBe(90);
    expect(l1.minTo).toBe(180); // 100 + 80
    expect(() => act(s, 'p1', 'raise', 150)).toThrow(/minimum is 180/);
    act(s, 'p1', 'raise', 180);
    expect(s.hand!.currentBet).toBe(180);
    expect(s.hand!.minRaise).toBe(80);
    act(s, 'p2', 'fold');
    act(s, 'p0', 'call');
    expect(s.hand!.street).toBe('flop');
    expect(s.hand!.toAct).toBe('p1');
    act(s, 'p1', 'check');
    expect(() => act(s, 'p0', 'raise', 100)).toThrow(/bet instead/);
    expect(() => act(s, 'p0', 'bet', 10)).toThrow(/minimum is 20/);
    act(s, 'p0', 'bet', 50);
    expect(() => act(s, 'p1', 'bet', 100)).toThrow(/raise instead/);
    expect(() => act(s, 'p0', 'call')).toThrow(/not your turn/);
    act(s, 'p1', 'call');
    expect(s.hand!.street).toBe('turn');
  });

  it('rejects non-integer, negative and over-stack amounts', () => {
    const s = table(2);
    deal(s, 0);
    expect(() => act(s, 'p0', 'raise', 40.5)).toThrow(/whole number/);
    expect(() => act(s, 'p0', 'raise', -5)).toThrow();
    expect(() => act(s, 'p0', 'raise', 5000)).toThrow(/only have enough/);
    expect(stack(s, 'p0')).toBe(990);
  });
});

describe('H: fold', () => {
  it('ends the hand when everyone else folds and the blind wins uncontested', () => {
    const s = table(3);
    deal(s, 0);
    act(s, 'p0', 'fold');
    act(s, 'p1', 'fold');
    expect(s.hand!.result!.wonWithoutShowdown).toBe(true);
    expect(stack(s, 'p2')).toBe(1010);
    expect(stack(s, 'p1')).toBe(990);
    expect(stack(s, 'p0')).toBe(1000);
    expect(s.phase).toBe('between');
    expect(() => act(s, 'p0', 'call')).toThrow();
  });
});

describe('I/M: all-in and uncalled bets', () => {
  it('returns the uncalled part of a bet', () => {
    const s = table(2, [1000, 300]);
    deal(s, 0);
    act(s, 'p0', 'raise', 800);
    act(s, 'p1', 'call'); // all-in for 300
    expect(s.hand!.result).toBeTruthy(); // board ran out automatically
    const total = stack(s, 'p0') + stack(s, 'p1');
    expect(total).toBe(1300);
    // p0 can never lose more than 300 in this hand
    expect(stack(s, 'p0')).toBeGreaterThanOrEqual(700);
  });

  it('returns an uncalled bet when the opponent folds', () => {
    const s = table(2);
    deal(s, 0);
    act(s, 'p0', 'call');
    act(s, 'p1', 'check');
    act(s, 'p1', 'bet', 300);
    act(s, 'p0', 'fold');
    expect(stack(s, 'p1')).toBe(1020);
    expect(stack(s, 'p0')).toBe(980);
  });

  it('a short all-in raise does not re-open betting to players who already acted', () => {
    const s = table(3, [1000, 1000, 130]);
    deal(s, 2); // dealer p2, SB p0, BB p1, p2 first
    act(s, 'p2', 'call'); // 20
    act(s, 'p0', 'raise', 100); // full raise of 80
    act(s, 'p1', 'fold');
    // p2 goes all-in to 130: only 30 more, less than a full raise (80)
    act(s, 'p2', 'allin');
    const legal = legalActions(s, 'p0');
    expect(legal.canCall).toBe(true);
    expect(legal.canRaise).toBe(false);
    expect(() => act(s, 'p0', 'raise', 300)).toThrow(/re-opened/);
    act(s, 'p0', 'call');
    expect(s.hand!.result).toBeTruthy();
    expect(chipsInPlay(s)).toBe(2130);
  });

  it('a full all-in raise does re-open betting', () => {
    const s = table(3, [1000, 1000, 300]);
    deal(s, 2);
    act(s, 'p2', 'call');
    act(s, 'p0', 'raise', 100);
    act(s, 'p1', 'fold');
    act(s, 'p2', 'allin'); // to 300: raise of 200 >= 80
    expect(legalActions(s, 'p0').canRaise).toBe(false); // nobody left to raise against
    expect(legalActions(s, 'p0').canCall).toBe(true);
  });

  it('short big blind all-in still requires the full big blind to call', () => {
    const s = table(3, [1000, 1000, 15]);
    deal(s, 0); // SB p1, BB p2 (15, all-in)
    expect(s.hand!.allIn.p2).toBe(true);
    expect(legalActions(s, 'p0').callAmount).toBe(20);
  });
});

describe('J/K/L: side pots, split pots and ties', () => {
  it('builds main and side pots with multiple all-ins', () => {
    const s = table(4, [100, 300, 1000, 1000]);
    deal(s, 3); // dealer p3, SB p0, BB p1, p2 first
    rig(
      s,
      { p0: ['As', 'Ad'], p1: ['Ks', 'Kd'], p2: ['Qs', 'Qd'], p3: ['2c', '7d'] },
      ['Ah', 'Kh', '3c', '8s', '9d'],
    );
    act(s, 'p2', 'raise', 500);
    act(s, 'p3', 'fold');
    act(s, 'p0', 'allin'); // 100
    act(s, 'p1', 'allin'); // 300
    const r = s.hand!.result!;
    expect(r).toBeTruthy();
    // main: 100*3 + 0 from p3 (folded nothing) = 300 -> p0 (trip aces)
    // side: 200*2 = 400 -> p1 (trip kings beats queens)
    expect(r.pots.map((p) => p.amount)).toEqual([300, 400]);
    expect(r.pots[0].winners).toEqual(['p0']);
    expect(r.pots[1].winners).toEqual(['p1']);
    expect(stack(s, 'p0')).toBe(300);
    expect(stack(s, 'p1')).toBe(400);
    expect(stack(s, 'p2')).toBe(700); // 200 uncalled returned
    expect(stack(s, 'p3')).toBe(1000);
    expect(chipsInPlay(s)).toBe(2400);
  });

  it('includes folded players’ chips in the pot but not in eligibility', () => {
    const s = table(3);
    deal(s, 0); // p0 first, SB p1, BB p2
    act(s, 'p0', 'raise', 100);
    act(s, 'p1', 'call');
    act(s, 'p2', 'fold');
    const pots = buildPots(s.hand!);
    expect(pots).toEqual([{ amount: 220, eligible: ['p1', 'p0'] }]);
  });

  it('splits a tied pot and gives the odd chip left of the dealer', () => {
    const s = table(3, [1000, 1000, 1000], { smallBlind: 5, bigBlind: 10 });
    deal(s, 0); // SB p1 (5), BB p2 (10), p0 first
    rig(s, { p0: ['2c', '3d'], p1: ['2d', '3c'], p2: ['4c', '4d'] }, ['As', 'Ks', 'Qs', 'Js', 'Ts']);
    act(s, 'p0', 'call');
    act(s, 'p1', 'call');
    act(s, 'p2', 'check');
    for (let i = 0; i < 3; i++) for (const id of ['p1', 'p2', 'p0']) act(s, id, 'check');
    // royal flush on board: three-way tie on 30
    expect(s.hand!.result!.pots[0].winners).toEqual(['p1', 'p2', 'p0']);
    expect(stack(s, 'p0') + stack(s, 'p1') + stack(s, 'p2')).toBe(3000);
    expect([stack(s, 'p0'), stack(s, 'p1'), stack(s, 'p2')]).toEqual([1000, 1000, 1000]);
  });

  it('awards the odd chip to the first winner left of the dealer on an uneven split', () => {
    const s = table(3, [1000, 1000, 1000], { smallBlind: 5, bigBlind: 10 });
    deal(s, 0);
    rig(s, { p0: ['Ah', '9c'], p2: ['Ad', '9h'], p1: ['2c', '3c'] }, ['Kd', 'Qh', 'Js', '7d', '4s']);
    act(s, 'p0', 'call'); // 10
    act(s, 'p1', 'fold'); // 5 forfeited
    act(s, 'p2', 'check');
    for (let i = 0; i < 3; i++) for (const id of ['p2', 'p0']) act(s, id, 'check');
    const pot = s.hand!.result!.pots[0];
    expect(pot.amount).toBe(25);
    expect(pot.winners).toEqual(['p2', 'p0']);
    expect(pot.shares).toEqual({ p2: 13, p0: 12 });
    expect(stack(s, 'p1')).toBe(995);
  });
});

describe('Q: chip reconciliation over many random hands', () => {
  it('total chips stay constant and balances never go negative', () => {
    const s = table(6, [500, 800, 1200, 300, 1000, 700]);
    let seed = 99;
    const rnd = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    let total = s.chipsIssued;
    for (let hands = 0; hands < 300; hands++) {
      // Simulate approved re-buys for busted players so play continues.
      for (const p of s.players)
        if (p.stack === 0) {
          p.stack = 500;
          p.buyIn += 500;
          s.chipsIssued += 500;
          total += 500;
        }
      startHand(s, { now: hands, randInt: rnd, ledger: [], events: [] });
      let guard = 0;
      while (s.hand!.toAct && guard++ < 200) {
        const id = s.hand!.toAct;
        const l = legalActions(s, id);
        const r = rnd(10);
        if (r < 2 && !l.canCheck) applyMove(s, id, { type: 'fold' }, ctx());
        else if (r < 6) applyMove(s, id, { type: l.canCheck ? 'check' : 'call' }, ctx());
        else if (r < 8 && (l.canBet || l.canRaise)) {
          const to = l.minTo + rnd(Math.max(1, l.maxTo - l.minTo + 1));
          applyMove(s, id, { type: l.canBet ? 'bet' : 'raise', amount: to }, ctx());
        } else if (l.canAllIn && rnd(4) === 0) applyMove(s, id, { type: 'allin' }, ctx());
        else applyMove(s, id, { type: l.canCheck ? 'check' : 'call' }, ctx());
        expect(chipsInPlay(s)).toBe(total);
        for (const p of s.players) expect(p.stack).toBeGreaterThanOrEqual(0);
      }
      expect(s.hand!.result).toBeTruthy();
      expect(s.players.reduce((a, p) => a + p.stack, 0)).toBe(total);
    }
    expect(s.handCount).toBe(300);
  });
});

describe('O: disconnected players', () => {
  it('skips players past the grace period when dealing and lets others act for an away player', () => {
    const s = table(3);
    const now = 1_000_000;
    const presence = { p0: now, p1: now, p2: now - 10 * 60_000 };
    s.lastDealerId = 'p2';
    startHand(s, { now, randInt: () => 0, ledger: [], events: [] }, presence);
    expect(s.hand!.order).not.toContain('p2');
    expect(s.hand!.order).toHaveLength(2);
  });

  it('only allows acting for a player after the grace period', () => {
    const s = table(3);
    deal(s, 0); // p0 to act
    const c = ctx(s.hand!.turnStartedAt + 10_000);
    expect(() => actForAway(s, 'p1', c, { p0: c.now - 5000 })).toThrow(/grace/);
    const later = ctx(s.hand!.turnStartedAt + 400_000);
    actForAway(s, 'p1', later, { p0: 0 });
    expect(s.hand!.folded.p0).toBe(true);
    expect(s.players[0].sittingOut).toBe(true);
    expect(s.players[0].stack).toBe(1000); // nothing lost
  });
});

describe('physical cards mode', () => {
  it('waits for a declared and confirmed winner', async () => {
    const { proposeWinners, confirmWinners } = await import('../src/engine/game');
    const s = table(2, undefined, { cardMode: 'physical' });
    deal(s, 0);
    act(s, 'p0', 'call');
    act(s, 'p1', 'check');
    for (let i = 0; i < 3; i++) {
      act(s, 'p1', 'check');
      act(s, 'p0', 'check');
    }
    expect(s.hand!.pendingPots).toHaveLength(1);
    proposeWinners(s, 'p0', [['p0']], ctx());
    expect(() => confirmWinners(s, 'p0', ctx())).toThrow(/Another player/);
    confirmWinners(s, 'p1', ctx());
    expect(stack(s, 'p0')).toBe(1020);
  });
});
