import { newDeck, shuffle, type Card } from './cards';
import { evaluate } from './evaluator';
import {
  GameError,
  type GameEvent,
  type Hand,
  type HandResult,
  type LedgerEntry,
  type LedgerType,
  type Move,
  type Player,
  type Pot,
  type TableConfig,
  type TableState,
} from './types';

export interface Ctx {
  now: number;
  randInt: (n: number) => number;
  ledger: LedgerEntry[];
  events: GameEvent[];
}

export function makeCtx(now: number, randInt: (n: number) => number): Ctx {
  return { now, randInt, ledger: [], events: [] };
}

const MAX_EVENTS = 60;
const MAX_HISTORY = 40;

// ---------------------------------------------------------------------------
// Table setup
// ---------------------------------------------------------------------------

export function validateConfig(c: TableConfig): void {
  const int = (v: number) => Number.isInteger(v) && v > 0;
  if (!c.name || c.name.trim().length === 0 || c.name.length > 40) throw new GameError('Table name must be 1–40 characters.');
  if (!Number.isInteger(c.maxPlayers) || c.maxPlayers < 2 || c.maxPlayers > 8) throw new GameError('Maximum players must be between 2 and 8.');
  if (!int(c.startingChips) || c.startingChips > 1_000_000_000) throw new GameError('Starting chips must be a positive whole number.');
  if (!int(c.smallBlind) || !int(c.bigBlind)) throw new GameError('Blinds must be positive whole numbers.');
  if (c.smallBlind > c.bigBlind) throw new GameError('Small blind cannot be bigger than the big blind.');
  if (c.bigBlind > c.startingChips) throw new GameError('Big blind cannot be more than the starting chips.');
  if (!Number.isInteger(c.graceSeconds) || c.graceSeconds < 30 || c.graceSeconds > 3600) throw new GameError('Grace period must be 30–3600 seconds.');
  if (c.cardMode !== 'digital' && c.cardMode !== 'physical') throw new GameError('Unknown card mode.');
}

export function createTableState(code: string, config: TableConfig, now: number): TableState {
  validateConfig(config);
  return {
    code,
    version: 0,
    createdAt: now,
    updatedAt: now,
    config,
    phase: 'lobby',
    paused: null,
    players: [],
    hand: null,
    handCount: 0,
    lastDealerId: null,
    chipsIssued: 0,
    proposals: [],
    history: [],
    stats: { totalPotted: 0, largestPot: 0, largestPotHand: 0 },
    events: [],
  };
}

export function player(state: TableState, id: string): Player {
  const p = state.players.find((x) => x.id === id);
  if (!p) throw new GameError('Player not found at this table.', 'not_found');
  return p;
}

export function nameOf(state: TableState, id: string): string {
  return state.players.find((x) => x.id === id)?.name ?? 'Unknown';
}

export function logEvent(state: TableState, ctx: Ctx, type: string, text: string, playerId?: string): void {
  const ev: GameEvent = { type, text, playerId, hand: state.hand?.no, at: ctx.now };
  state.events.push(ev);
  if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
  ctx.events.push(ev);
}

function ledger(state: TableState, ctx: Ctx, type: LedgerType, p: Player, amount: number, note?: string): void {
  ctx.ledger.push({ type, playerId: p.id, amount, balanceAfter: p.stack, hand: state.hand?.no ?? state.handCount, note, at: ctx.now });
}

export function seatedPlayers(state: TableState): Player[] {
  return state.players.filter((p) => !p.left);
}

export function addPlayer(
  state: TableState,
  info: { id: string; name: string; profileId: string; seat?: number },
  ctx: Ctx,
): Player {
  if (state.phase === 'ended') throw new GameError('This session has ended.');
  const name = info.name.trim();
  if (name.length < 1 || name.length > 20) throw new GameError('Nickname must be 1–20 characters.');
  const seated = seatedPlayers(state);
  if (seated.length >= state.config.maxPlayers) throw new GameError('This table is full.', 'full');
  if (state.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
    throw new GameError('That nickname is already taken at this table.', 'name_taken');
  const taken = new Set(seated.map((p) => p.seat));
  let seat = info.seat;
  if (seat !== undefined) {
    if (!Number.isInteger(seat) || seat < 0 || seat >= state.config.maxPlayers) throw new GameError('Invalid seat.');
    if (taken.has(seat)) throw new GameError('That seat is taken.', 'seat_taken');
  } else {
    seat = 0;
    while (taken.has(seat)) seat++;
  }
  const p: Player = {
    id: info.id,
    name,
    seat,
    stack: state.config.startingChips,
    profileId: info.profileId,
    joinedAt: ctx.now,
    left: false,
    sittingOut: false,
    buyIn: state.config.startingChips,
    won: 0,
    lost: 0,
    handsPlayed: 0,
  };
  state.players.push(p);
  state.chipsIssued += p.stack;
  ledger(state, ctx, 'initial_allocation', p, p.stack, 'Starting chips');
  logEvent(state, ctx, 'join', `${p.name} sat down with ${p.stack}.`, p.id);
  return p;
}

// ---------------------------------------------------------------------------
// Hand lifecycle
// ---------------------------------------------------------------------------

/** Players who will be dealt into the next hand. */
export function eligibleForHand(state: TableState, presence: Record<string, number>, now: number): Player[] {
  const graceMs = state.config.graceSeconds * 1000;
  return seatedPlayers(state)
    .filter((p) => p.stack > 0 && !p.sittingOut)
    .filter((p) => {
      const seen = presence[p.id];
      return seen === undefined ? true : now - seen <= graceMs;
    })
    .sort((a, b) => a.seat - b.seat);
}

function nextBySeat(players: Player[], afterSeat: number): Player {
  const sorted = players.slice().sort((a, b) => a.seat - b.seat);
  return sorted.find((p) => p.seat > afterSeat) ?? sorted[0];
}

export function startHand(state: TableState, ctx: Ctx, presence: Record<string, number> = {}): Hand {
  if (state.phase === 'ended') throw new GameError('This session has ended.');
  if (state.paused) throw new GameError('The game is paused.');
  if (state.hand && !state.hand.result) throw new GameError('A hand is already in progress.', 'conflict');
  const players = eligibleForHand(state, presence, ctx.now);
  if (players.length < 2) throw new GameError('At least two players with chips are needed to deal.');

  // Dealer: random for the first hand, then the next eligible seat clockwise.
  let dealer: Player;
  const prev = state.lastDealerId ? state.players.find((p) => p.id === state.lastDealerId) : null;
  if (!prev) {
    dealer = players[ctx.randInt(players.length)];
  } else {
    dealer = nextBySeat(players, prev.seat);
  }
  const order: string[] = [];
  let cur = dealer;
  for (let i = 0; i < players.length; i++) {
    cur = nextBySeat(players, cur.seat);
    order.push(cur.id);
  }
  // order now starts left of dealer and ends with dealer.
  const headsUp = order.length === 2;
  const sbId = headsUp ? dealer.id : order[0];
  const bbId = headsUp ? order[0] : order[1];

  const deck = shuffle(newDeck(), ctx.randInt);
  const hand: Hand = {
    no: state.handCount + 1,
    dealerId: dealer.id,
    sbId,
    bbId,
    order,
    deck,
    hole: {},
    board: [],
    street: 'preflop',
    currentBet: 0,
    minRaise: state.config.bigBlind,
    toAct: null,
    streetBet: {},
    total: {},
    folded: {},
    allIn: {},
    acted: {},
    betAtAction: {},
    actions: [],
    turnStartedAt: ctx.now,
  };
  for (const id of order) {
    hand.streetBet[id] = 0;
    hand.total[id] = 0;
    hand.folded[id] = false;
    hand.allIn[id] = false;
    hand.acted[id] = false;
  }
  state.hand = hand;
  state.handCount = hand.no;
  state.lastDealerId = dealer.id;
  state.phase = 'playing';
  state.proposals = state.proposals.filter((p) => p.type !== 'end_session');

  // Deal two hole cards each, one at a time starting left of the dealer.
  for (let r = 0; r < 2; r++)
    for (const id of order) {
      (hand.hole[id] ??= []).push(hand.deck.pop()!);
    }

  logEvent(state, ctx, 'hand_start', `Hand #${hand.no}. ${nameOf(state, dealer.id)} has the dealer button.`);
  postBlind(state, ctx, sbId, state.config.smallBlind, 'small blind');
  postBlind(state, ctx, bbId, state.config.bigBlind, 'big blind');
  hand.currentBet = state.config.bigBlind;
  hand.minRaise = state.config.bigBlind;

  // Preflop: first to act is left of the big blind (heads-up: the dealer/small blind).
  const bbIdx = order.indexOf(bbId);
  hand.toAct = order[(bbIdx + 1) % order.length];
  hand.turnStartedAt = ctx.now;
  advanceIfNeeded(state, ctx);
  assertReconciled(state);
  return hand;
}

function commit(state: TableState, ctx: Ctx, id: string, chips: number, type: LedgerType, note?: string): void {
  const hand = state.hand!;
  const p = player(state, id);
  if (chips < 0 || !Number.isInteger(chips)) throw new GameError('Invalid chip amount.');
  if (chips > p.stack) throw new GameError('Not enough chips.');
  p.stack -= chips;
  hand.streetBet[id] += chips;
  hand.total[id] += chips;
  if (p.stack === 0) hand.allIn[id] = true;
  ledger(state, ctx, type, p, -chips, note);
}

function postBlind(state: TableState, ctx: Ctx, id: string, amount: number, label: string): void {
  const p = player(state, id);
  const chips = Math.min(amount, p.stack);
  commit(state, ctx, id, chips, 'blind', label);
  logEvent(state, ctx, 'blind', `${p.name} posts the ${label} (${chips}${p.stack === 0 ? ', all-in' : ''}).`, id);
}

// ---------------------------------------------------------------------------
// Legal actions
// ---------------------------------------------------------------------------

export interface Legal {
  isTurn: boolean;
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  /** True if the call puts the player all-in. */
  callIsAllIn: boolean;
  canBet: boolean;
  canRaise: boolean;
  /** Minimum and maximum "raise to"/"bet to" totals for this street. */
  minTo: number;
  maxTo: number;
  canAllIn: boolean;
  stack: number;
  streetBet: number;
  currentBet: number;
}

export function legalActions(state: TableState, id: string): Legal {
  const none: Legal = {
    isTurn: false, canFold: false, canCheck: false, canCall: false, callAmount: 0, callIsAllIn: false,
    canBet: false, canRaise: false, minTo: 0, maxTo: 0, canAllIn: false, stack: 0, streetBet: 0, currentBet: 0,
  };
  const hand = state.hand;
  const p = state.players.find((x) => x.id === id);
  if (!hand || !p || hand.result || hand.toAct !== id || state.paused || hand.street === 'showdown') return { ...none, stack: p?.stack ?? 0 };
  const streetBet = hand.streetBet[id];
  const toCall = Math.max(0, hand.currentBet - streetBet);
  const maxTo = streetBet + p.stack;
  const reopened = !hand.acted[id] || hand.currentBet - (hand.betAtAction[id] ?? 0) >= hand.minRaise;
  // Someone else must still be able to respond for a raise to make sense.
  const othersCanAct = hand.order.some((o) => o !== id && !hand.folded[o] && !hand.allIn[o]);
  const canBet = hand.currentBet === 0 && p.stack > 0 && othersCanAct;
  const canRaise = hand.currentBet > 0 && p.stack > toCall && reopened && othersCanAct;
  const minTo = canBet ? Math.min(state.config.bigBlind, maxTo) : canRaise ? Math.min(hand.currentBet + hand.minRaise, maxTo) : 0;
  return {
    isTurn: true,
    canFold: true,
    canCheck: toCall === 0,
    canCall: toCall > 0,
    callAmount: Math.min(toCall, p.stack),
    callIsAllIn: toCall > 0 && p.stack <= toCall,
    canBet,
    canRaise,
    minTo,
    maxTo: canBet || canRaise ? maxTo : 0,
    canAllIn: p.stack > 0 && (canBet || canRaise || toCall >= p.stack),
    stack: p.stack,
    streetBet,
    currentBet: hand.currentBet,
  };
}

// ---------------------------------------------------------------------------
// Applying moves
// ---------------------------------------------------------------------------

export function applyMove(state: TableState, id: string, move: Move, ctx: Ctx): void {
  if (state.phase === 'ended') throw new GameError('This session has ended.');
  const hand = state.hand;
  if (!hand || hand.result || state.phase !== 'playing') throw new GameError('There is no hand in progress.');
  if (state.paused) throw new GameError('The game is paused.');
  if (hand.toAct !== id) throw new GameError("It's not your turn.", 'not_your_turn');
  const legal = legalActions(state, id);
  const p = player(state, id);
  const prevBet = hand.currentBet;

  switch (move.type) {
    case 'fold': {
      hand.folded[id] = true;
      hand.acted[id] = true;
      ctx.ledger.push({
        type: 'fold', playerId: id, amount: 0, balanceAfter: p.stack, hand: hand.no,
        note: `Folded; ${hand.total[id]} already in the pot is forfeited`, at: ctx.now,
      });
      logEvent(state, ctx, 'fold', `${p.name} folds.`, id);
      break;
    }
    case 'check': {
      if (!legal.canCheck) throw new GameError('You cannot check: there is a bet to call.');
      hand.acted[id] = true;
      hand.betAtAction[id] = hand.currentBet;
      logEvent(state, ctx, 'check', `${p.name} checks.`, id);
      break;
    }
    case 'call': {
      if (!legal.canCall) throw new GameError('There is nothing to call.');
      const chips = legal.callAmount;
      commit(state, ctx, id, chips, hand.allIn[id] || chips === p.stack ? 'all_in' : 'call', 'Call');
      hand.acted[id] = true;
      hand.betAtAction[id] = hand.currentBet;
      logEvent(state, ctx, 'call', `${p.name} calls ${chips}${hand.allIn[id] ? ' and is all-in' : ''}.`, id);
      break;
    }
    case 'bet':
    case 'raise':
    case 'allin': {
      let to: number;
      if (move.type === 'allin') {
        if (!legal.canAllIn) throw new GameError('You cannot go all-in right now; you may only call or fold.');
        to = legal.streetBet + p.stack;
        // An all-in that does not exceed the current bet is just a call.
        if (to <= hand.currentBet) {
          commit(state, ctx, id, p.stack, 'all_in', 'All-in call');
          hand.acted[id] = true;
          hand.betAtAction[id] = hand.currentBet;
          logEvent(state, ctx, 'allin', `${p.name} calls all-in for ${to}.`, id);
          break;
        }
      } else {
        to = Number(move.amount);
        if (!Number.isInteger(to)) throw new GameError('Enter a whole number of chips.');
        if (move.type === 'bet' && !legal.canBet) throw new GameError(hand.currentBet > 0 ? 'There is already a bet; raise instead.' : 'You cannot bet now.');
        if (move.type === 'raise' && !legal.canRaise) throw new GameError(hand.currentBet === 0 ? 'There is no bet to raise; bet instead.' : 'Betting has not been re-opened to you; you may only call or fold.');
        if (to > legal.maxTo) throw new GameError(`You only have enough for ${legal.maxTo}.`);
        if (to < legal.minTo) throw new GameError(`The minimum is ${legal.minTo}.`);
      }
      const chips = to - hand.streetBet[id];
      const isAllIn = chips === p.stack;
      const label: LedgerType = isAllIn ? 'all_in' : prevBet === 0 ? 'bet' : 'raise';
      commit(state, ctx, id, chips, label, prevBet === 0 ? `Bet to ${to}` : `Raise to ${to}`);
      const increment = to - prevBet;
      if (increment >= hand.minRaise) hand.minRaise = increment; // full bet/raise
      hand.currentBet = to;
      hand.acted[id] = true;
      hand.betAtAction[id] = to;
      const verb = prevBet === 0 ? 'bets' : 'raises to';
      const short = increment < hand.minRaise && isAllIn ? ' (not a full raise)' : '';
      logEvent(state, ctx, label, `${p.name} ${isAllIn ? 'goes all-in, ' : ''}${verb} ${to}${short}.`, id);
      break;
    }
    default:
      throw new GameError('Unknown action.');
  }
  hand.actions.push({ playerId: id, type: move.type, amount: hand.streetBet[id], street: hand.street, at: ctx.now });
  hand.toAct = nextToAct(hand, id);
  hand.turnStartedAt = ctx.now;
  advanceIfNeeded(state, ctx);
  assertReconciled(state);
}

function live(hand: Hand): string[] {
  return hand.order.filter((id) => !hand.folded[id]);
}

function needsToAct(hand: Hand, id: string): boolean {
  if (hand.folded[id] || hand.allIn[id]) return false;
  const others = hand.order.filter((o) => o !== id && !hand.folded[o] && !hand.allIn[o]);
  if (others.length === 0 && hand.streetBet[id] >= hand.currentBet) return false;
  return !hand.acted[id] || hand.streetBet[id] < hand.currentBet;
}

function nextToAct(hand: Hand, afterId: string): string | null {
  const n = hand.order.length;
  const start = hand.order.indexOf(afterId);
  for (let i = 1; i <= n; i++) {
    const id = hand.order[(start + i) % n];
    if (needsToAct(hand, id)) return id;
  }
  return null;
}

function advanceIfNeeded(state: TableState, ctx: Ctx): void {
  const hand = state.hand!;
  // Guard: if the current actor no longer needs to act, find the next one.
  if (hand.toAct && !needsToAct(hand, hand.toAct)) hand.toAct = nextToAct(hand, hand.toAct);

  while (true) {
    const remaining = live(hand);
    if (remaining.length === 1) {
      returnUncalled(state, ctx);
      awardUncontested(state, ctx, remaining[0]);
      return;
    }
    if (hand.toAct) return; // betting continues
    // Betting round complete.
    returnUncalled(state, ctx);
    if (hand.street === 'river') {
      goToShowdown(state, ctx);
      return;
    }
    dealNextStreet(state, ctx);
    const canAct = remaining.filter((id) => !hand.allIn[id]);
    if (canAct.length >= 2) {
      hand.toAct = hand.order.find((id) => needsToAct(hand, id)) ?? null;
      hand.turnStartedAt = ctx.now;
    } else {
      hand.toAct = null; // everyone is all-in (or one player left with chips): run the board out
    }
  }
}

function returnUncalled(state: TableState, ctx: Ctx): void {
  const hand = state.hand!;
  const bets = hand.order.map((id) => ({ id, amt: hand.total[id] })).sort((a, b) => b.amt - a.amt);
  if (bets.length < 2) return;
  const top = bets[0];
  const excess = top.amt - bets[1].amt;
  if (excess <= 0) return;
  const p = player(state, top.id);
  p.stack += excess;
  hand.total[top.id] -= excess;
  hand.streetBet[top.id] = Math.max(0, hand.streetBet[top.id] - excess);
  if (p.stack > 0) hand.allIn[top.id] = false;
  ledger(state, ctx, 'uncalled_refund', p, excess, 'Uncalled bet returned');
  logEvent(state, ctx, 'refund', `${excess} uncalled returned to ${p.name}.`, p.id);
}

function dealNextStreet(state: TableState, ctx: Ctx): void {
  const hand = state.hand!;
  const next = hand.street === 'preflop' ? 'flop' : hand.street === 'flop' ? 'turn' : 'river';
  hand.deck.pop(); // burn
  const count = next === 'flop' ? 3 : 1;
  for (let i = 0; i < count; i++) hand.board.push(hand.deck.pop()!);
  hand.street = next;
  hand.currentBet = 0;
  hand.minRaise = state.config.bigBlind;
  for (const id of hand.order) {
    hand.streetBet[id] = 0;
    hand.acted[id] = false;
    hand.betAtAction[id] = 0;
  }
  const label = next === 'flop' ? 'The flop' : next === 'turn' ? 'The turn' : 'The river';
  const shown = state.config.cardMode === 'digital' ? `: ${hand.board.slice(-count).join(' ')}` : '';
  logEvent(state, ctx, next, `${label}${shown}.`);
}

/** Build main and side pots from each player's total contribution. */
export function buildPots(hand: Hand): Pot[] {
  const contrib: Record<string, number> = { ...hand.total };
  const pots: Pot[] = [];
  while (true) {
    const liveWithChips = hand.order.filter((id) => !hand.folded[id] && contrib[id] > 0);
    const anyChips = hand.order.some((id) => contrib[id] > 0);
    if (!anyChips) break;
    if (liveWithChips.length === 0) {
      // Only folded money left (should not happen after uncalled refunds); give it to the last pot.
      const rest = hand.order.reduce((s, id) => s + contrib[id], 0);
      if (pots.length) pots[pots.length - 1].amount += rest;
      break;
    }
    const level = Math.min(...liveWithChips.map((id) => contrib[id]));
    let amount = 0;
    for (const id of hand.order) {
      const take = Math.min(contrib[id], level);
      amount += take;
      contrib[id] -= take;
    }
    const eligible = liveWithChips.slice();
    const last = pots[pots.length - 1];
    if (last && last.eligible.length === eligible.length && last.eligible.every((e) => eligible.includes(e))) last.amount += amount;
    else pots.push({ amount, eligible });
  }
  return pots;
}

function potTotal(hand: Hand): number {
  return hand.order.reduce((s, id) => s + hand.total[id], 0);
}

function awardUncontested(state: TableState, ctx: Ctx, winnerId: string): void {
  const hand = state.hand!;
  const pot = potTotal(hand);
  const p = player(state, winnerId);
  const pots: Pot[] = [{ amount: pot, eligible: [winnerId], winners: [winnerId], shares: { [winnerId]: pot } }];
  p.stack += pot;
  ledger(state, ctx, 'pot_win', p, pot, 'Won uncontested');
  logEvent(state, ctx, 'win', `${p.name} wins ${pot}.`, winnerId);
  finishHand(state, ctx, pots, {}, {}, true, `${p.name} wins ${pot} (everyone else folded).`);
}

function goToShowdown(state: TableState, ctx: Ctx): void {
  const hand = state.hand!;
  hand.street = 'showdown';
  hand.toAct = null;
  const pots = buildPots(hand);
  if (state.config.cardMode === 'physical') {
    hand.pendingPots = pots;
    logEvent(state, ctx, 'showdown', 'Showdown! Reveal your cards and choose the winner.');
    return;
  }
  const contenders = live(hand);
  const values: Record<string, ReturnType<typeof evaluate>> = {};
  for (const id of contenders) values[id] = evaluate([...hand.hole[id], ...hand.board]);
  const winners = pots.map((pot) => {
    const best = Math.max(...pot.eligible.map((id) => values[id].score));
    return pot.eligible.filter((id) => values[id].score === best);
  });
  const shown: Record<string, Card[]> = {};
  const names: Record<string, string> = {};
  for (const id of contenders) {
    shown[id] = hand.hole[id].slice();
    names[id] = values[id].name;
  }
  distribute(state, ctx, pots, winners, shown, names);
}

/** Split each pot between its winners; odd chips go to winners closest to the left of the dealer. */
function distribute(
  state: TableState,
  ctx: Ctx,
  pots: Pot[],
  winners: string[][],
  shown: Record<string, Card[]>,
  names: Record<string, string>,
): void {
  const hand = state.hand!;
  const parts: string[] = [];
  pots.forEach((pot, i) => {
    const w = hand.order.filter((id) => winners[i].includes(id)); // seat order from left of dealer
    const share = Math.floor(pot.amount / w.length);
    let odd = pot.amount - share * w.length;
    pot.winners = w;
    pot.shares = {};
    for (const id of w) {
      const amt = share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd--;
      pot.shares[id] = amt;
      const p = player(state, id);
      p.stack += amt;
      ledger(state, ctx, i === 0 ? 'pot_win' : 'side_pot_win', p, amt, `${i === 0 ? 'Main pot' : `Side pot ${i}`}${w.length > 1 ? ' (split)' : ''}`);
    }
    const label = i === 0 ? 'main pot' : `side pot ${i}`;
    const who = w.map((id) => nameOf(state, id)).join(' & ');
    const hn = w.length && names[w[0]] ? ` with ${names[w[0]].toLowerCase()}` : '';
    parts.push(`${who} ${w.length > 1 ? 'split' : 'wins'} the ${label} (${pot.amount})${hn}`);
  });
  for (const line of parts) logEvent(state, ctx, 'win', line + '.');
  finishHand(state, ctx, pots, shown, names, false, parts.join('; ') + '.');
}

function finishHand(
  state: TableState,
  ctx: Ctx,
  pots: Pot[],
  shown: Record<string, Card[]>,
  names: Record<string, string>,
  uncontested: boolean,
  summary: string,
): void {
  const hand = state.hand!;
  const potSize = pots.reduce((s, p) => s + p.amount, 0);
  const net: Record<string, number> = {};
  for (const id of hand.order) {
    const won = pots.reduce((s, p) => s + (p.shares?.[id] ?? 0), 0);
    net[id] = won - hand.total[id];
    const p = player(state, id);
    p.handsPlayed++;
    if (net[id] > 0) p.won += net[id];
    else p.lost += -net[id];
  }
  for (const id of hand.order) hand.total[id] = 0; // chips have been paid out
  for (const id of hand.order) hand.streetBet[id] = 0;
  hand.toAct = null;
  hand.pendingPots = undefined;
  hand.winnerProposal = undefined;
  const result: HandResult = { pots, shown, handNames: names, net, wonWithoutShowdown: uncontested, summary };
  hand.result = result;
  state.phase = 'between';
  state.stats.totalPotted += potSize;
  if (potSize > state.stats.largestPot) {
    state.stats.largestPot = potSize;
    state.stats.largestPotHand = hand.no;
  }
  state.history.push({
    no: hand.no,
    board: state.config.cardMode === 'digital' ? hand.board.slice() : [],
    pot: potSize,
    winners: [...new Set(pots.flatMap((p) => p.winners ?? []))],
    summary,
    at: ctx.now,
  });
  if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY);
  for (const p of seatedPlayers(state)) {
    if (p.stack === 0 && hand.order.includes(p.id)) logEvent(state, ctx, 'bust', `${p.name} is out of chips.`, p.id);
  }
}

// ---------------------------------------------------------------------------
// Physical-cards showdown: players declare and confirm winners per pot
// ---------------------------------------------------------------------------

export function proposeWinners(state: TableState, byId: string, winners: string[][], ctx: Ctx): void {
  const hand = state.hand;
  if (!hand || !hand.pendingPots) throw new GameError('There is no showdown waiting for a winner.');
  player(state, byId);
  if (winners.length !== hand.pendingPots.length) throw new GameError('Choose a winner for every pot.');
  hand.pendingPots.forEach((pot, i) => {
    const w = winners[i];
    if (!Array.isArray(w) || w.length === 0) throw new GameError('Every pot needs at least one winner.');
    if (!w.every((id) => pot.eligible.includes(id))) throw new GameError('A chosen winner is not eligible for that pot.');
    if (new Set(w).size !== w.length) throw new GameError('Duplicate winner.');
  });
  hand.winnerProposal = { by: byId, winners, at: ctx.now };
  logEvent(state, ctx, 'winner_proposed', `${nameOf(state, byId)} proposed the winner. Another player must confirm.`, byId);
}

export function confirmWinners(state: TableState, byId: string, ctx: Ctx): void {
  const hand = state.hand;
  if (!hand || !hand.pendingPots || !hand.winnerProposal) throw new GameError('There is no winner proposal to confirm.');
  if (hand.winnerProposal.by === byId) throw new GameError('Another player has to confirm your choice.');
  player(state, byId);
  const winners = hand.winnerProposal.winners;
  const pots = hand.pendingPots;
  logEvent(state, ctx, 'winner_confirmed', `${nameOf(state, byId)} confirmed the result.`, byId);
  distribute(state, ctx, pots, winners, {}, {});
}

export function rejectWinners(state: TableState, byId: string, ctx: Ctx): void {
  const hand = state.hand;
  if (!hand || !hand.winnerProposal) throw new GameError('There is no winner proposal.');
  hand.winnerProposal = undefined;
  logEvent(state, ctx, 'winner_rejected', `${nameOf(state, byId)} rejected the proposed result.`, byId);
}

// ---------------------------------------------------------------------------
// Away players
// ---------------------------------------------------------------------------

/** When the player to act has been disconnected past the grace period, others may check/fold for them. */
export function actForAway(state: TableState, byId: string, ctx: Ctx, presence: Record<string, number>): void {
  const hand = state.hand;
  if (!hand || !hand.toAct || hand.result) throw new GameError('Nobody needs to act.');
  const target = hand.toAct;
  if (target === byId) throw new GameError("It's your turn; just act.");
  player(state, byId);
  const seen = presence[target] ?? 0;
  const waited = ctx.now - Math.max(seen, hand.turnStartedAt);
  if (ctx.now - seen < state.config.graceSeconds * 1000 || waited < state.config.graceSeconds * 1000)
    throw new GameError('That player is still within their grace period.');
  const legal = legalActions(state, target);
  const p = player(state, target);
  p.sittingOut = true;
  logEvent(state, ctx, 'away', `${p.name} is away; ${nameOf(state, byId)} ${legal.canCheck ? 'checked' : 'folded'} for them.`, target);
  applyMove(state, target, { type: legal.canCheck ? 'check' : 'fold' }, ctx);
}

// ---------------------------------------------------------------------------
// Integrity
// ---------------------------------------------------------------------------

export function chipsInPlay(state: TableState): number {
  const stacks = state.players.reduce((s, p) => s + p.stack, 0);
  const inPot = state.hand ? state.hand.order.reduce((s, id) => s + state.hand!.total[id], 0) : 0;
  return stacks + inPot;
}

export function assertReconciled(state: TableState): void {
  for (const p of state.players) if (p.stack < 0 || !Number.isInteger(p.stack)) throw new GameError('Integrity check failed: negative balance.', 'integrity');
  const inPlay = chipsInPlay(state);
  if (inPlay !== state.chipsIssued)
    throw new GameError(`Integrity check failed: ${inPlay} chips in play but ${state.chipsIssued} issued.`, 'integrity');
  if (state.hand && !state.hand.result) {
    const all = [...state.hand.deck, ...state.hand.board, ...Object.values(state.hand.hole).flat()];
    if (new Set(all).size !== all.length) throw new GameError('Integrity check failed: duplicate card.', 'integrity');
  }
}
