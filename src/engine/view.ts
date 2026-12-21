import type { Card } from './cards';
import { legalActions, type Legal } from './game';
import type { GameEvent, HandResult, HandSummary, Phase, Pot, Proposal, Street, TableConfig, TableState } from './types';

export type PlayerStatus = 'waiting' | 'ready' | 'active' | 'folded' | 'all-in' | 'disconnected' | 'left' | 'out';

export interface PublicPlayer {
  id: string;
  name: string;
  seat: number;
  stack: number;
  status: PlayerStatus;
  connected: boolean;
  /** Seconds since the device was last seen (null if never). */
  lastSeenSec: number | null;
  sittingOut: boolean;
  left: boolean;
  buyIn: number;
  won: number;
  lost: number;
  net: number;
  handsPlayed: number;
  inHand: boolean;
  streetBet: number;
  handTotal: number;
  profileId: string;
}

export interface PublicHand {
  no: number;
  dealerId: string;
  sbId: string;
  bbId: string;
  order: string[];
  board: Card[];
  street: Street;
  currentBet: number;
  minRaise: number;
  toAct: string | null;
  pot: number;
  turnStartedAt: number;
  myCards: Card[];
  result: HandResult | null;
  pendingPots: Pot[] | null;
  winnerProposal: { by: string; winners: string[][]; at: number } | null;
  lastActions: { playerId: string; type: string; amount: number; street: Street }[];
}

export interface PublicState {
  code: string;
  version: number;
  config: TableConfig;
  phase: Phase;
  paused: { by: string; at: number } | null;
  players: PublicPlayer[];
  hand: PublicHand | null;
  handCount: number;
  chipsIssued: number;
  proposals: Proposal[];
  history: HandSummary[];
  stats: TableState['stats'];
  events: GameEvent[];
  createdAt: number;
  endedAt: number | null;
  serverNow: number;
  me: { id: string; legal: Legal } | null;
}

export const CONNECTED_WINDOW_MS = 20_000;

export function toPublic(state: TableState, viewerId: string | null, presence: Record<string, number>, now: number): PublicState {
  const hand = state.hand;
  const players: PublicPlayer[] = state.players.map((p) => {
    const seen = presence[p.id];
    const connected = seen !== undefined && now - seen < CONNECTED_WINDOW_MS;
    const inHand = !!hand && !hand.result && hand.order.includes(p.id);
    let status: PlayerStatus;
    if (p.left) status = 'left';
    else if (!connected) status = 'disconnected';
    else if (inHand && hand!.folded[p.id]) status = 'folded';
    else if (inHand && hand!.allIn[p.id]) status = 'all-in';
    else if (inHand) status = 'active';
    else if (p.stack === 0 && state.phase !== 'lobby') status = 'out';
    else if (p.sittingOut) status = 'waiting';
    else status = 'ready';
    return {
      id: p.id,
      name: p.name,
      seat: p.seat,
      stack: p.stack,
      status,
      connected,
      lastSeenSec: seen === undefined ? null : Math.max(0, Math.round((now - seen) / 1000)),
      sittingOut: p.sittingOut,
      left: p.left,
      buyIn: p.buyIn,
      won: p.won,
      lost: p.lost,
      net: p.stack - p.buyIn,
      handsPlayed: p.handsPlayed,
      inHand,
      streetBet: hand && hand.order.includes(p.id) ? hand.streetBet[p.id] : 0,
      handTotal: hand && hand.order.includes(p.id) ? hand.total[p.id] : 0,
      profileId: p.profileId,
    };
  });

  let pub: PublicHand | null = null;
  if (hand) {
    const digital = state.config.cardMode === 'digital';
    pub = {
      no: hand.no,
      dealerId: hand.dealerId,
      sbId: hand.sbId,
      bbId: hand.bbId,
      order: hand.order,
      board: digital ? hand.board : [],
      street: hand.street,
      currentBet: hand.currentBet,
      minRaise: hand.minRaise,
      toAct: hand.toAct,
      pot: hand.order.reduce((s, id) => s + hand.total[id], 0),
      turnStartedAt: hand.turnStartedAt,
      // Private: only the viewer's own hole cards, never the deck.
      myCards: digital && viewerId && hand.hole[viewerId] ? hand.hole[viewerId] : [],
      result: hand.result ?? null,
      pendingPots: hand.pendingPots ?? null,
      winnerProposal: hand.winnerProposal ?? null,
      lastActions: hand.actions.slice(-12).map((a) => ({ playerId: a.playerId, type: a.type, amount: a.amount, street: a.street })),
    };
  }
  return {
    code: state.code,
    version: state.version,
    config: state.config,
    phase: state.phase,
    paused: state.paused,
    players,
    hand: pub,
    handCount: state.handCount,
    chipsIssued: state.chipsIssued,
    proposals: state.proposals,
    history: state.history,
    stats: state.stats,
    events: state.events.slice(-30),
    createdAt: state.createdAt,
    endedAt: state.endedAt ?? null,
    serverNow: now,
    me: viewerId ? { id: viewerId, legal: legalActions(state, viewerId) } : null,
  };
}
