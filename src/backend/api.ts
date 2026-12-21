/**
 * Server-authoritative request handler. The same code runs inside Google Apps Script
 * (production, backed by Google Sheets) and in Node (local server + tests).
 * The frontend never computes balances or winners; it only sends intents.
 */
import {
  actForAway,
  addPlayer,
  applyMove,
  assertReconciled,
  confirmWinners,
  createTableState,
  logEvent,
  makeCtx,
  nameOf,
  player,
  proposeWinners,
  rejectWinners,
  seatedPlayers,
  startHand,
  type Ctx,
} from '../engine/game';
import { GameError, type Move, type Proposal, type TableConfig, type TableState } from '../engine/types';
import { toPublic } from '../engine/view';
import {
  acknowledgeLoan,
  confirmRepayment,
  createLoan,
  figures,
  LoanError,
  percentToBp,
  recordRepayment,
  rejectRepayment,
  toMinor,
  type Loan,
  type LoanEvent,
} from '../engine/loans';
import type { Store } from './store';

export interface Env {
  now(): number;
  randInt(n: number): number;
}

interface TableRecord {
  state: TableState;
  tokens: Record<string, string>; // token -> playerId
  seatPins: Record<string, string>; // playerId -> 4-digit PIN for switching devices
  tablePin: string | null;
  recent: string[]; // recently applied action ids (idempotency)
}

interface Profile {
  id: string;
  secret: string;
  name: string;
  createdAt: number;
  tables: string[];
  loans: string[];
}

type Req = Record<string, any> & { action: string };
type Res = Record<string, any>;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function randomString(env: Env, alphabet: string, len: number): string {
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[env.randInt(alphabet.length)];
  return s;
}

function fail(message: string, code = 'invalid'): never {
  throw new GameError(message, code);
}

function str(v: unknown, field: string, max = 200): string {
  if (typeof v !== 'string') fail(`Missing ${field}.`);
  if ((v as string).length > max) fail(`${field} is too long.`);
  return v as string;
}

function normCode(v: unknown): string {
  const c = str(v, 'table code', 10).trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(c)) fail('Table codes are six letters or numbers.');
  return c;
}

export function handle(req: Req, store: Store, env: Env): Res {
  try {
    const fn = ACTIONS[req?.action];
    if (!fn) fail('Unknown request.');
    return { ok: true, ...fn(req, store, env) };
  } catch (e) {
    if (e instanceof GameError) return { ok: false, error: e.message, code: e.code };
    if (e instanceof LoanError) return { ok: false, error: e.message, code: 'invalid' };
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: 'Something went wrong on the server. Please try again.', detail: msg, code: 'server' };
  }
}

// ---------------------------------------------------------------------------
// Profiles (anonymous device identities)
// ---------------------------------------------------------------------------

function authProfile(req: Req, store: Store, env: Env, create = true): Profile {
  const id = str(req.profileId, 'profile', 40);
  const secret = str(req.secret, 'profile secret', 80);
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(id) || secret.length < 16) fail('Invalid device identity.', 'auth');
  const key = `profile:${id}`;
  let p = store.get<Profile>(key);
  if (!p) {
    if (!create) fail('Unknown device.', 'auth');
    p = { id, secret, name: '', createdAt: env.now(), tables: [], loans: [] };
    store.put(key, p);
  } else if (p.secret !== secret) {
    fail('This device identity is not valid.', 'auth');
  }
  return p;
}

// ---------------------------------------------------------------------------
// Table helpers
// ---------------------------------------------------------------------------

function loadTable(store: Store, code: string): TableRecord {
  const rec = store.get<TableRecord>(`table:${code}`);
  if (!rec) fail('No table with that code. Check the code and try again.', 'not_found');
  return rec;
}

function saveTable(store: Store, rec: TableRecord, ctx: Ctx): void {
  assertReconciled(rec.state);
  rec.state.version++;
  rec.state.updatedAt = ctx.now;
  store.put(`table:${rec.state.code}`, rec);
  const code = rec.state.code;
  if (ctx.ledger.length)
    store.append(
      'Ledger',
      ctx.ledger.map((l) => [code, new Date(l.at).toISOString(), l.hand, l.playerId, nameOf(rec.state, l.playerId), l.type, l.amount, l.balanceAfter, l.note ?? '']),
    );
  if (ctx.events.length)
    store.append(
      'Events',
      ctx.events.map((e) => [code, new Date(e.at).toISOString(), e.hand ?? '', e.type, e.playerId ?? '', e.text]),
    );
}

function playerFromToken(rec: TableRecord, token: unknown): string {
  const t = typeof token === 'string' ? token : '';
  const pid = rec.tokens[t];
  if (!pid) fail('You are not seated at this table on this device. Join the table first.', 'auth');
  return pid;
}

function view(store: Store, rec: TableRecord, pid: string | null, now: number) {
  const presence = store.presence(rec.state.code, rec.state.players.map((p) => p.id));
  return toPublic(rec.state, pid, presence, now);
}

/** Common path for every state-changing table action: lock, load, authenticate, de-duplicate, mutate, save. */
function mutateTable(
  req: Req,
  store: Store,
  env: Env,
  fn: (rec: TableRecord, pid: string, ctx: Ctx, presence: Record<string, number>) => void,
  opts: { checkVersion?: boolean } = {},
): Res {
  const code = normCode(req.code);
  return store.withLock(() => {
    const now = env.now();
    const rec = loadTable(store, code);
    const pid = playerFromToken(rec, req.token);
    store.touch(code, pid, now);
    const actionId = typeof req.actionId === 'string' ? req.actionId.slice(0, 64) : '';
    if (actionId && rec.recent.includes(actionId)) {
      return { duplicate: true, state: view(store, rec, pid, now) };
    }
    if (opts.checkVersion && typeof req.v === 'number' && req.v !== rec.state.version) {
      fail('The table changed just before your tap arrived. Please look again and retry.', 'stale');
    }
    const ctx = makeCtx(now, env.randInt);
    const presence = store.presence(code, rec.state.players.map((p) => p.id));
    fn(rec, pid, ctx, presence);
    if (actionId) {
      rec.recent.push(actionId);
      if (rec.recent.length > 200) rec.recent.splice(0, rec.recent.length - 200);
    }
    saveTable(store, rec, ctx);
    return { state: view(store, rec, pid, now) };
  });
}

function parseConfig(c: any): TableConfig {
  const n = (v: unknown, d: number) => (v === undefined || v === null || v === '' ? d : Number(v));
  return {
    name: String(c?.name ?? '').trim().slice(0, 40) || 'Poker Night',
    maxPlayers: n(c?.maxPlayers, 8),
    startingChips: n(c?.startingChips, 1000),
    smallBlind: n(c?.smallBlind, 10),
    bigBlind: n(c?.bigBlind, 20),
    currency: String(c?.currency ?? 'chips').slice(0, 12) || 'chips',
    graceSeconds: n(c?.graceSeconds, 300),
    cardMode: c?.cardMode === 'physical' ? 'physical' : 'digital',
    hasPin: !!c?.pin,
  };
}

function issueSeat(rec: TableRecord, env: Env, pid: string): { token: string; seatPin: string } {
  const token = randomString(env, TOKEN_ALPHABET, 32);
  rec.tokens[token] = pid;
  if (!rec.seatPins[pid]) rec.seatPins[pid] = String(1000 + env.randInt(9000));
  return { token, seatPin: rec.seatPins[pid] };
}

function rememberTable(store: Store, profile: Profile, code: string, name: string): void {
  if (name) profile.name = name;
  profile.tables = [code, ...profile.tables.filter((c) => c !== code)].slice(0, 30);
  store.put(`profile:${profile.id}`, profile);
}

function majority(n: number): number {
  return Math.floor(n / 2) + 1;
}

function proposalNeeds(state: TableState, p: Proposal): { voters: string[]; needed: number } {
  const seated = seatedPlayers(state).map((x) => x.id);
  if (p.type === 'adjustment') {
    const voters = seated.filter((id) => id !== p.targetId);
    return { voters, needed: Math.max(1, majority(voters.length)) };
  }
  return { voters: seated, needed: majority(seated.length) };
}

function resolveProposals(rec: TableRecord, ctx: Ctx): void {
  const s = rec.state;
  for (const p of s.proposals.slice()) {
    const { voters, needed } = proposalNeeds(s, p);
    const yes = p.approvals.filter((id) => voters.includes(id)).length;
    const no = p.rejections.filter((id) => voters.includes(id)).length;
    if (no > voters.length - needed) {
      s.proposals = s.proposals.filter((x) => x.id !== p.id);
      logEvent(s, ctx, 'proposal_rejected', p.type === 'end_session' ? 'The vote to end the session did not pass.' : `The chip adjustment for ${nameOf(s, p.targetId!)} was rejected.`);
      continue;
    }
    if (yes < needed) continue;
    if (p.type === 'end_session') {
      if (s.phase === 'playing') continue; // applied once the hand finishes
      s.proposals = [];
      s.phase = 'ended';
      s.endedAt = ctx.now;
      logEvent(s, ctx, 'session_ended', 'The session has ended. Final balances are locked.');
    } else {
      const target = player(s, p.targetId!);
      if (s.phase === 'playing' && s.hand?.order.includes(target.id)) continue; // wait until the hand ends
      const amount = p.amount!;
      if (target.stack + amount < 0) {
        s.proposals = s.proposals.filter((x) => x.id !== p.id);
        logEvent(s, ctx, 'proposal_rejected', `Adjustment cancelled: ${target.name} does not have enough chips.`);
        continue;
      }
      target.stack += amount;
      target.buyIn += amount;
      s.chipsIssued += amount;
      if (amount > 0) target.sittingOut = false;
      ctx.ledger.push({ type: 'adjustment', playerId: target.id, amount, balanceAfter: target.stack, hand: s.handCount, note: p.reason || 'Approved adjustment', at: ctx.now });
      s.proposals = s.proposals.filter((x) => x.id !== p.id);
      logEvent(s, ctx, 'adjustment', `Approved: ${target.name} ${amount > 0 ? 'receives' : 'returns'} ${Math.abs(amount)} chips.`, target.id);
    }
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

const ACTIONS: Record<string, (req: Req, store: Store, env: Env) => Res> = {
  ping: (_req, _store, env) => ({ pong: true, now: env.now() }),

  createTable(req, store, env) {
    return store.withLock(() => {
      const profile = authProfile(req, store, env);
      const now = env.now();
      const config = parseConfig(req.config);
      const pin = req.config?.pin ? String(req.config.pin).trim() : '';
      if (pin && !/^\d{4,8}$/.test(pin)) fail('The table PIN must be 4–8 digits.');
      let code = '';
      for (let i = 0; i < 20 && (!code || store.get(`table:${code}`)); i++) code = randomString(env, CODE_ALPHABET, 6);
      if (store.get(`table:${code}`)) fail('Could not create a table code. Please try again.');
      const state = createTableState(code, config, now);
      const rec: TableRecord = { state, tokens: {}, seatPins: {}, tablePin: pin || null, recent: [] };
      const ctx = makeCtx(now, env.randInt);
      logEvent(state, ctx, 'created', `Table "${config.name}" created.`);
      const pid = randomString(env, TOKEN_ALPHABET, 12);
      addPlayer(state, { id: pid, name: str(req.name, 'nickname', 20), profileId: profile.id }, ctx);
      const seat = issueSeat(rec, env, pid);
      store.touch(code, pid, now);
      saveTable(store, rec, ctx);
      rememberTable(store, profile, code, req.name);
      return { code, playerId: pid, ...seat, state: view(store, rec, pid, now) };
    });
  },

  tableInfo(req, store, env) {
    const code = normCode(req.code);
    const rec = loadTable(store, code);
    const s = rec.state;
    const presence = store.presence(code, s.players.map((p) => p.id));
    const now = env.now();
    return {
      code,
      name: s.config.name,
      config: s.config,
      phase: s.phase,
      hasPin: !!rec.tablePin,
      seats: Array.from({ length: s.config.maxPlayers }, (_, i) => {
        const p = seatedPlayers(s).find((x) => x.seat === i);
        return p ? { seat: i, name: p.name, connected: presence[p.id] !== undefined && now - presence[p.id] < 20000 } : { seat: i, name: null, connected: false };
      }),
      leftPlayers: s.players.filter((p) => p.left).map((p) => p.name),
    };
  },

  joinTable(req, store, env) {
    const code = normCode(req.code);
    return store.withLock(() => {
      const profile = authProfile(req, store, env);
      const now = env.now();
      const rec = loadTable(store, code);
      const s = rec.state;
      if (s.phase === 'ended') fail('This session has ended. You can view its summary instead.', 'ended');
      if (rec.tablePin && String(req.pin ?? '').trim() !== rec.tablePin) fail('Wrong table PIN.', 'pin');
      const ctx = makeCtx(now, env.randInt);
      // This device already has a seat: reconnect instead of taking a second one.
      let existing = s.players.find((p) => p.profileId === profile.id);
      if (existing) {
        if (existing.left) {
          const seated = seatedPlayers(s);
          if (seated.length >= s.config.maxPlayers) fail('This table is full.', 'full');
          if (seated.some((p) => p.seat === existing!.seat)) {
            let seat = 0;
            while (seated.some((p) => p.seat === seat)) seat++;
            existing.seat = seat;
          }
          existing.left = false;
          existing.sittingOut = false;
          logEvent(s, ctx, 'rejoin', `${existing.name} is back at the table with ${existing.stack}.`, existing.id);
        }
        const seat = issueSeat(rec, env, existing.id);
        store.touch(code, existing.id, now);
        saveTable(store, rec, ctx);
        rememberTable(store, profile, code, existing.name);
        return { code, playerId: existing.id, ...seat, reconnected: true, state: view(store, rec, existing.id, now) };
      }
      const pid = randomString(env, TOKEN_ALPHABET, 12);
      const seatReq = req.seat === undefined || req.seat === null ? undefined : Number(req.seat);
      addPlayer(s, { id: pid, name: str(req.name, 'nickname', 20), profileId: profile.id, seat: seatReq }, ctx);
      const seat = issueSeat(rec, env, pid);
      store.touch(code, pid, now);
      saveTable(store, rec, ctx);
      rememberTable(store, profile, code, req.name);
      return { code, playerId: pid, ...seat, state: view(store, rec, pid, now) };
    });
  },

  /** Move your seat to a new phone using your nickname and personal seat PIN. */
  reclaimSeat(req, store, env) {
    const code = normCode(req.code);
    return store.withLock(() => {
      const profile = authProfile(req, store, env);
      const now = env.now();
      const rec = loadTable(store, code);
      const s = rec.state;
      const name = str(req.name, 'nickname', 20).trim().toLowerCase();
      const p = s.players.find((x) => x.name.toLowerCase() === name);
      if (!p || rec.seatPins[p.id] !== String(req.seatPin ?? '').trim()) fail('Nickname or seat PIN is not right.', 'auth');
      const ctx = makeCtx(now, env.randInt);
      // Revoke the old device's tokens for this seat.
      for (const [t, id] of Object.entries(rec.tokens)) if (id === p.id) delete rec.tokens[t];
      if (p.left) {
        const seated = seatedPlayers(s);
        if (seated.length >= s.config.maxPlayers) fail('This table is full.', 'full');
        p.left = false;
      }
      p.sittingOut = false;
      logEvent(s, ctx, 'reconnect', `${p.name} moved to a new device.`, p.id);
      const seat = issueSeat(rec, env, p.id);
      store.touch(code, p.id, now);
      saveTable(store, rec, ctx);
      rememberTable(store, profile, code, p.name);
      return { code, playerId: p.id, ...seat, state: view(store, rec, p.id, now) };
    });
  },

  /** Polled by every device. Cheap when nothing changed. Also records that this device is online. */
  state(req, store, env) {
    const code = normCode(req.code);
    const now = env.now();
    const rec = loadTable(store, code);
    let pid: string | null = null;
    if (req.token) {
      pid = rec.tokens[req.token] ?? null;
      if (pid) store.touch(code, pid, now);
    }
    const presence = store.presence(code, rec.state.players.map((p) => p.id));
    if (typeof req.v === 'number' && req.v === rec.state.version) {
      const seen: Record<string, number | null> = {};
      for (const p of rec.state.players) seen[p.id] = presence[p.id] === undefined ? null : Math.round((now - presence[p.id]) / 1000);
      return { same: true, version: rec.state.version, seen, serverNow: now, me: pid };
    }
    return { state: toPublic(rec.state, pid, presence, now), me: pid };
  },

  act: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      const m = req.move as Move;
      if (!m || typeof m.type !== 'string') fail('Missing action.');
      applyMove(rec.state, pid, { type: m.type, amount: m.amount === undefined ? undefined : Number(m.amount) }, ctx);
      resolveProposals(rec, ctx);
    }, { checkVersion: true }),

  start: (req, store, env) =>
    mutateTable(req, store, env, (rec, _pid, ctx, presence) => {
      startHand(rec.state, ctx, presence);
    }, { checkVersion: true }),

  pause: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      const s = rec.state;
      if (s.phase === 'ended') fail('This session has ended.');
      if (s.paused) fail('The game is already paused.');
      s.paused = { by: pid, at: ctx.now };
      logEvent(s, ctx, 'pause', `${nameOf(s, pid)} paused the game.`, pid);
    }),

  resume: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      const s = rec.state;
      if (!s.paused) fail('The game is not paused.');
      s.paused = null;
      if (s.hand && !s.hand.result) s.hand.turnStartedAt = ctx.now;
      logEvent(s, ctx, 'resume', `${nameOf(s, pid)} resumed the game.`, pid);
    }),

  sitOut: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      const p = player(rec.state, pid);
      p.sittingOut = !!req.value;
      logEvent(rec.state, ctx, 'sit', p.sittingOut ? `${p.name} will sit out the next hands.` : `${p.name} is back in the game.`, pid);
    }),

  leave: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      const s = rec.state;
      const h = s.hand;
      if (h && !h.result && h.order.includes(pid) && !h.folded[pid])
        fail('Finish or fold this hand before leaving the table.');
      const p = player(s, pid);
      p.left = true;
      p.sittingOut = true;
      s.proposals = s.proposals.filter((x) => x.targetId !== pid);
      logEvent(s, ctx, 'leave', `${p.name} left the table with ${p.stack}. Their chips are kept for them.`, pid);
      resolveProposals(rec, ctx);
    }),

  propose: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      const s = rec.state;
      if (s.phase === 'ended') fail('This session has ended.');
      const type = req.type === 'adjustment' ? 'adjustment' : req.type === 'end_session' ? 'end_session' : fail('Unknown proposal.');
      if (s.proposals.some((p) => p.type === type && (type === 'end_session' || p.targetId === req.targetId)))
        fail('There is already a vote open for that.');
      const prop: Proposal = { id: randomString(env, TOKEN_ALPHABET, 10), type, by: pid, approvals: [], rejections: [], createdAt: ctx.now };
      if (type === 'adjustment') {
        const target = player(s, str(req.targetId, 'player', 20));
        const amount = Number(req.amount);
        if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1_000_000_000) fail('Enter a whole number of chips (not zero).');
        if (target.stack + amount < 0) fail(`${target.name} only has ${target.stack} chips.`);
        prop.targetId = target.id;
        prop.amount = amount;
        prop.reason = String(req.reason ?? '').slice(0, 100);
        if (pid !== target.id) prop.approvals.push(pid);
        logEvent(s, ctx, 'proposal', `${nameOf(s, pid)} asked to ${amount > 0 ? 'give' : 'take'} ${Math.abs(amount)} chips ${amount > 0 ? 'to' : 'from'} ${target.name}. Other players must approve.`, pid);
      } else {
        if (s.phase === 'playing') fail('Finish the current hand before ending the session.');
        prop.approvals.push(pid);
        logEvent(s, ctx, 'proposal', `${nameOf(s, pid)} wants to end the session. A majority must agree.`, pid);
      }
      s.proposals.push(prop);
      resolveProposals(rec, ctx);
    }),

  vote: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      const s = rec.state;
      const prop = s.proposals.find((p) => p.id === req.proposalId);
      if (!prop) fail('That vote has already closed.');
      if (prop.type === 'adjustment' && prop.targetId === pid) fail('You cannot vote on your own chip adjustment.');
      prop.approvals = prop.approvals.filter((x) => x !== pid);
      prop.rejections = prop.rejections.filter((x) => x !== pid);
      if (req.approve) prop.approvals.push(pid);
      else prop.rejections.push(pid);
      logEvent(s, ctx, 'vote', `${nameOf(s, pid)} voted ${req.approve ? 'yes' : 'no'}.`, pid);
      resolveProposals(rec, ctx);
    }),

  awayAct: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx, presence) => {
      actForAway(rec.state, pid, ctx, presence);
      resolveProposals(rec, ctx);
    }, { checkVersion: true }),

  declareWinners: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      proposeWinners(rec.state, pid, req.winners, ctx);
    }, { checkVersion: true }),

  confirmWinners: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      confirmWinners(rec.state, pid, ctx);
      resolveProposals(rec, ctx);
    }, { checkVersion: true }),

  rejectWinners: (req, store, env) =>
    mutateTable(req, store, env, (rec, pid, ctx) => {
      rejectWinners(rec.state, pid, ctx);
    }),

  /** Full chip ledger for the table. Balances are public to everyone at the table. */
  ledger(req, store) {
    const code = normCode(req.code);
    const rec = loadTable(store, code);
    playerFromToken(rec, req.token);
    const rows = store.query('Ledger', code).map((r) => ({
      time: String(r[1]), hand: Number(r[2]) || 0, playerId: String(r[3]), player: String(r[4]),
      type: String(r[5]), amount: Number(r[6]), balanceAfter: Number(r[7]), note: String(r[8] ?? ''),
    }));
    return { rows };
  },

  /** Read-only summary of a table (works after the session has ended). */
  summary(req, store, env) {
    const code = normCode(req.code);
    const rec = loadTable(store, code);
    const pid = req.token ? rec.tokens[req.token] ?? null : null;
    return { state: view(store, rec, pid, env.now()) };
  },

  myTables(req, store, env) {
    const profile = authProfile(req, store, env);
    const tables = profile.tables
      .map((code) => store.get<TableRecord>(`table:${code}`))
      .filter((r): r is TableRecord => !!r)
      .map((r) => {
        const me = r.state.players.find((p) => p.profileId === profile.id);
        return {
          code: r.state.code,
          name: r.state.config.name,
          phase: r.state.phase,
          players: seatedPlayers(r.state).length,
          myStack: me?.stack ?? null,
          myNet: me ? me.stack - me.buyIn : null,
          currency: r.state.config.currency,
          updatedAt: r.state.updatedAt,
        };
      });
    return { tables };
  },

  // ---------------------------- Loans ------------------------------------

  loans(req, store, env) {
    const profile = authProfile(req, store, env);
    const loans = profile.loans
      .map((id) => store.get<Loan>(`loan:${id}`))
      .filter((l): l is Loan => !!l)
      .map((l) => ({ ...l, figures: figures(l), myRole: l.lenderId === profile.id ? 'lender' : 'borrower' }));
    return { loans };
  },

  /** People this device has sat at a table with (for choosing a loan counterparty). */
  contacts(req, store, env) {
    const profile = authProfile(req, store, env);
    const seen = new Map<string, { profileId: string; name: string; table: string }>();
    for (const code of profile.tables) {
      const r = store.get<TableRecord>(`table:${code}`);
      if (!r) continue;
      for (const p of r.state.players) {
        if (p.profileId !== profile.id && !seen.has(p.profileId)) seen.set(p.profileId, { profileId: p.profileId, name: p.name, table: r.state.config.name });
      }
    }
    return { contacts: [...seen.values()] };
  },

  loanCreate(req, store, env) {
    return store.withLock(() => {
      const me = authProfile(req, store, env);
      const now = env.now();
      const otherId = str(req.counterpartyId, 'other person', 40);
      const other = store.get<Profile>(`profile:${otherId}`);
      if (!other) fail('That person could not be found.');
      // You can only record loans with people you have actually played with.
      const shared = me.tables.some((code) => {
        const r = store.get<TableRecord>(`table:${code}`);
        return !!r && r.state.players.some((p) => p.profileId === otherId);
      });
      if (!shared) fail('You can only record loans with people you have played with.');
      const myName = str(req.myName ?? me.name ?? 'Me', 'your name', 20) || me.name || 'Me';
      const otherName = str(req.counterpartyName ?? other.name, 'their name', 20) || other.name || 'Player';
      const iLent = req.direction !== 'borrowed';
      const loan = createLoan({
        id: randomString(env, TOKEN_ALPHABET, 12),
        lenderId: iLent ? me.id : other.id,
        lenderName: iLent ? myName : otherName,
        borrowerId: iLent ? other.id : me.id,
        borrowerName: iLent ? otherName : myName,
        principal: toMinor(Number(req.principal)),
        rateBp: percentToBp(Number(req.ratePct)),
        currency: String(req.currency ?? '£').slice(0, 4),
        loanDate: str(req.loanDate, 'loan date', 10),
        notes: String(req.notes ?? ''),
        createdBy: me.id,
        now,
      });
      store.put(`loan:${loan.id}`, loan);
      for (const pid of [me.id, other.id]) {
        const p = pid === me.id ? me : other;
        p.loans = [loan.id, ...p.loans.filter((x) => x !== loan.id)];
        store.put(`profile:${p.id}`, p);
      }
      appendLoanEvent(store, loan.id, loan.events[0]);
      return { loan: { ...loan, figures: figures(loan), myRole: iLent ? 'lender' : 'borrower' } };
    });
  },

  loanAck: (req, store, env) => mutateLoan(req, store, env, (loan, me, now) => acknowledgeLoan(loan, me, now)),
  loanRepay: (req, store, env) =>
    mutateLoan(req, store, env, (loan, me, now) =>
      recordRepayment(loan, me, { id: randomString(env, TOKEN_ALPHABET, 10), amount: toMinor(Number(req.amount)), date: str(req.date, 'date', 10), note: req.note }, now),
    ),
  loanConfirmRepayment: (req, store, env) => mutateLoan(req, store, env, (loan, me, now) => confirmRepayment(loan, me, str(req.repaymentId, 'repayment', 20), now)),
  loanRejectRepayment: (req, store, env) => mutateLoan(req, store, env, (loan, me, now) => rejectRepayment(loan, me, str(req.repaymentId, 'repayment', 20), now)),
};

function appendLoanEvent(store: Store, loanId: string, ev: LoanEvent): void {
  store.append('LoanEvents', [[loanId, new Date(ev.at).toISOString(), ev.by, ev.type, ev.amount ?? '', ev.text]]);
}

function mutateLoan(req: Req, store: Store, env: Env, fn: (loan: Loan, me: string, now: number) => LoanEvent): Res {
  return store.withLock(() => {
    const me = authProfile(req, store, env);
    const loan = store.get<Loan>(`loan:${str(req.loanId, 'loan', 20)}`);
    if (!loan || (loan.lenderId !== me.id && loan.borrowerId !== me.id)) fail('Loan not found.', 'not_found');
    const ev = fn(loan, me.id, env.now());
    store.put(`loan:${loan.id}`, loan);
    appendLoanEvent(store, loan.id, ev);
    return { loan: { ...loan, figures: figures(loan), myRole: loan.lenderId === me.id ? 'lender' : 'borrower' } };
  });
}
