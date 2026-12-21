import type { Card } from './cards';

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';
export type Phase = 'lobby' | 'playing' | 'between' | 'ended';
export type CardMode = 'digital' | 'physical';

export type LedgerType =
  | 'initial_allocation'
  | 'blind'
  | 'bet'
  | 'call'
  | 'raise'
  | 'fold'
  | 'all_in'
  | 'pot_win'
  | 'side_pot_win'
  | 'uncalled_refund'
  | 'adjustment';

export interface LedgerEntry {
  type: LedgerType;
  playerId: string;
  /** Signed change to the player's stack (negative = chips moved into the pot). */
  amount: number;
  balanceAfter: number;
  hand: number;
  note?: string;
  at: number;
}

export interface GameEvent {
  type: string;
  playerId?: string;
  hand?: number;
  text: string;
  at: number;
}

export interface TableConfig {
  name: string;
  maxPlayers: number;
  startingChips: number;
  smallBlind: number;
  bigBlind: number;
  /** Display unit, e.g. "chips" or "£". Chips are not necessarily cash. */
  currency: string;
  /** Seconds a disconnected player keeps their seat before being skipped. */
  graceSeconds: number;
  cardMode: CardMode;
  hasPin: boolean;
}

export interface Player {
  id: string;
  name: string;
  seat: number;
  stack: number;
  profileId: string;
  joinedAt: number;
  /** Player chose to leave. Chips are preserved; they can rejoin. */
  left: boolean;
  /** Not dealt in (busted, away, or by choice). */
  sittingOut: boolean;
  /** Total chips ever allocated (initial allocation + approved adjustments). */
  buyIn: number;
  won: number;
  lost: number;
  handsPlayed: number;
}

export interface Pot {
  amount: number;
  eligible: string[];
  winners?: string[];
  shares?: Record<string, number>;
}

export interface HandResult {
  pots: Pot[];
  /** Cards shown at showdown (only players who reached showdown). */
  shown: Record<string, Card[]>;
  handNames: Record<string, string>;
  /** Net change per player for this hand. */
  net: Record<string, number>;
  wonWithoutShowdown: boolean;
  summary: string;
}

export interface ActionLog {
  playerId: string;
  type: string;
  amount: number;
  street: Street;
  at: number;
}

export interface Hand {
  no: number;
  dealerId: string;
  sbId: string;
  bbId: string;
  /** Player ids dealt in, in seat order starting left of the dealer. */
  order: string[];
  deck: Card[];
  hole: Record<string, Card[]>;
  board: Card[];
  street: Street;
  currentBet: number;
  minRaise: number;
  toAct: string | null;
  /** Chips put in on the current street. */
  streetBet: Record<string, number>;
  /** Chips put in during the whole hand (not yet awarded). */
  total: Record<string, number>;
  folded: Record<string, boolean>;
  allIn: Record<string, boolean>;
  acted: Record<string, boolean>;
  /** Bet level the player faced/made when they last acted (for re-opening rules). */
  betAtAction: Record<string, number>;
  actions: ActionLog[];
  /** Physical-cards mode: pots waiting for players to declare winners. */
  pendingPots?: Pot[];
  winnerProposal?: { by: string; winners: string[][]; at: number };
  result?: HandResult;
  /** When it became the current player's turn. */
  turnStartedAt: number;
}

export interface Proposal {
  id: string;
  type: 'end_session' | 'adjustment';
  by: string;
  targetId?: string;
  amount?: number;
  reason?: string;
  approvals: string[];
  rejections: string[];
  createdAt: number;
}

export interface HandSummary {
  no: number;
  board: Card[];
  pot: number;
  winners: string[];
  summary: string;
  at: number;
}

export interface TableState {
  code: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  config: TableConfig;
  phase: Phase;
  paused: { by: string; at: number } | null;
  players: Player[];
  hand: Hand | null;
  handCount: number;
  lastDealerId: string | null;
  /** Total chips put into circulation (sum of every allocation/adjustment). */
  chipsIssued: number;
  proposals: Proposal[];
  history: HandSummary[];
  stats: { totalPotted: number; largestPot: number; largestPotHand: number };
  events: GameEvent[];
  endedAt?: number;
}

export interface Move {
  type: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';
  /** For bet/raise: the total the player's street bet becomes ("raise to"). */
  amount?: number;
}

export class GameError extends Error {
  constructor(message: string, public code = 'invalid') {
    super(message);
  }
}
