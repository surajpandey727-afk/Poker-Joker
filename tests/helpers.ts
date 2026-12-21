import { newDeck } from '../src/engine/cards';
import { addPlayer, createTableState, makeCtx, startHand, type Ctx } from '../src/engine/game';
import type { TableConfig, TableState } from '../src/engine/types';

export function seq(): (n: number) => number {
  let i = 0;
  return (n: number) => (i++ * 7919) % n;
}

export function cfg(over: Partial<TableConfig> = {}): TableConfig {
  return { name: 'Test', maxPlayers: 8, startingChips: 1000, smallBlind: 10, bigBlind: 20, currency: 'chips', graceSeconds: 300, cardMode: 'digital', hasPin: false, ...over };
}

export function ctx(now = 1_000_000): Ctx {
  return makeCtx(now, seq());
}

/** Create a table with players named p0..pN-1 sitting in seats 0..N-1, with optional custom stacks. */
export function table(n: number, stacks?: number[], over: Partial<TableConfig> = {}): TableState {
  const s = createTableState('TEST01', cfg(over), 0);
  for (let i = 0; i < n; i++) {
    addPlayer(s, { id: `p${i}`, name: `P${i}`, profileId: `prof${i}` }, ctx());
    if (stacks) {
      const p = s.players[i];
      s.chipsIssued += stacks[i] - p.stack;
      p.buyIn = stacks[i];
      p.stack = stacks[i];
    }
  }
  return s;
}

/** Start a hand with a chosen dealer (by forcing the previous dealer). */
export function deal(s: TableState, dealerIdx: number, c: Ctx = ctx()) {
  const prevSeat = (dealerIdx - 1 + s.players.length) % s.players.length;
  s.lastDealerId = s.players.find((p) => p.seat === prevSeat)!.id;
  return startHand(s, c);
}

/** Replace hole cards and arrange the deck so the given board comes out (burns handled). */
export function rig(s: TableState, holes: Record<string, string[]>, board: string[]): void {
  const h = s.hand!;
  for (const [id, cards] of Object.entries(holes)) h.hole[id] = cards;
  const used = new Set([...Object.values(h.hole).flat(), ...board]);
  const rest = newDeck().filter((c) => !used.has(c));
  const burns = rest.splice(0, 3);
  // pop order: burn, f1, f2, f3, burn, turn, burn, river
  const popOrder = [burns[0], board[0], board[1], board[2], burns[1], board[3], burns[2], board[4]];
  h.deck = [...rest, ...popOrder.reverse()];
}
