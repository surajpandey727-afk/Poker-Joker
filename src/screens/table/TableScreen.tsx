import { AnimatePresence, motion } from 'framer-motion';
import { BarChart3, Coins, DoorOpen, Flag, History, KeyRound, Menu, Pause, Play, Share2, UserMinus, UserPlus, Vote } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PublicPlayer, PublicState } from '../../engine/view';
import { amount, chips, signed } from '../../lib/format';
import { getSeat } from '../../lib/identity';
import { joinLink } from '../../lib/api';
import { go } from '../../lib/router';
import { useTable } from '../../lib/useTable';
import { Confirm, LiveBadge, PlayingCard, Sheet, Stat, TopBar, useToast } from '../../components/ui';
import { BetSheet } from './BetSheet';
import { PokerTable, StatusPill } from './PokerTable';
import { Rules } from '../Rules';

export function TableScreen({ code, fresh }: { code: string; fresh: boolean }) {
  const toast = useToast();
  const t = useTable(code, (m) => toast(m, 'error'));
  const seat = getSeat(code);
  const s = t.state;
  const meId = s?.me?.id ?? null;
  const me = s?.players.find((p) => p.id === meId) ?? null;
  const [menu, setMenu] = useState(false);
  const [shareOpen, setShareOpen] = useState(fresh);
  const [inspect, setInspect] = useState<PublicPlayer | null>(null);

  // Gentle buzz when it becomes my turn.
  const myTurn = !!s?.me?.legal.isTurn;
  const prevTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !prevTurn.current) navigator.vibrate?.([60, 40, 60]);
    prevTurn.current = myTurn;
  }, [myTurn]);

  if (!s) {
    return (
      <div className="min-h-full">
        <TopBar title="Loading table…" onBack={() => go('')} />
        <div className="p-8 text-center text-lg text-mute">{t.error ?? 'Connecting to the table…'}</div>
      </div>
    );
  }

  if (s.phase === 'ended') {
    return (
      <div className="min-h-full">
        <TopBar title={s.config.name} onBack={() => go('')} />
        <div className="mx-auto max-w-xl p-6 text-center">
          <Flag className="mx-auto text-gold" size={40} />
          <h2 className="mt-3 font-display text-3xl font-semibold">Session finished</h2>
          <p className="mt-2 text-mute">Final balances are locked and saved.</p>
          <button className="btn btn-gold mt-6 w-full" onClick={() => go(`summary/${code}`)}>
            View session summary
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <TopBar
        title={
          <div className="leading-tight">
            <div className="truncate">{s.config.name}</div>
            <div className="text-xs font-normal text-mute">
              <span className="font-mono tracking-widest text-gold">{s.code}</span> · {chips(s.config.smallBlind)}/{chips(s.config.bigBlind)}
            </div>
          </div>
        }
        right={
          <div className="flex items-center gap-2">
            <LiveBadge live={t.live} error={t.error} />
            <button className="btn btn-dark raised !min-h-[46px] !px-3 !text-base" onClick={() => setMenu(true)} aria-label="Menu">
              <Menu size={20} /> Menu
            </button>
          </div>
        }
      />

      {!seat || !me ? (
        <div className="mx-4 mb-3 rounded-2xl border border-gold/40 bg-lift p-4">
          <div className="font-semibold">You are watching this table.</div>
          <button className="btn btn-gold mt-3 w-full" onClick={() => go(`join/${code}`)}>
            <UserPlus /> Join this table
          </button>
        </div>
      ) : null}

      {s.paused && (
        <div className="mx-4 mb-3 flex items-center gap-3 rounded-2xl border border-gold/50 bg-[#221c10] p-4">
          <Pause className="text-gold" />
          <div className="flex-1 font-semibold">Game paused by {name(s, s.paused.by)}</div>
          {me && (
            <button className="btn btn-gold !min-h-[46px]" disabled={t.busy} onClick={() => t.send('resume')}>
              <Play size={18} /> Resume
            </button>
          )}
        </div>
      )}

      <Proposals state={s} meId={meId} send={t.send} busy={t.busy} />

      {s.phase === 'lobby' ? (
        <Lobby state={s} meId={meId} send={t.send} busy={t.busy} onShare={() => setShareOpen(true)} />
      ) : (
        <>
          <div className="px-2">
            <PokerTable state={s} meId={meId} onSeat={setInspect} />
          </div>
          <div className="flex-1" />
          {me && <ActionArea state={s} me={me} send={t.send} busy={t.busy} />}
          {!me && <TurnInfo state={s} />}
        </>
      )}

      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} state={s} />
      <TableMenu open={menu} onClose={() => setMenu(false)} state={s} me={me} send={t.send} busy={t.busy} onShare={() => { setMenu(false); setShareOpen(true); }} />
      <Sheet open={!!inspect} onClose={() => setInspect(null)} title={inspect?.name ?? ''}>
        {inspect && <PlayerDetail state={s} p={s.players.find((x) => x.id === inspect.id) ?? inspect} />}
      </Sheet>
    </div>
  );
}

function name(s: PublicState, id: string | null | undefined): string {
  return s.players.find((p) => p.id === id)?.name ?? 'Someone';
}

type Send = ReturnType<typeof useTable>['send'];

// ---------------------------------------------------------------------------

function Lobby({ state: s, meId, send, busy, onShare }: { state: PublicState; meId: string | null; send: Send; busy: boolean; onShare: () => void }) {
  const seated = s.players.filter((p) => !p.left);
  const canStart = seated.filter((p) => p.stack > 0 && !p.sittingOut).length >= 2;
  return (
    <div className="mx-auto w-full max-w-xl flex-1 px-4 pb-10">
      <div className="surface p-5 text-center">
        <div className="label">Table code</div>
        <div className="mt-1 font-mono text-5xl font-bold tracking-[0.3em] text-gold">{s.code}</div>
        <button className="btn btn-dark raised mt-4 w-full !text-lg" onClick={onShare}>
          <Share2 className="text-gold" /> SHARE TABLE
        </button>
      </div>
      <div className="mt-5 flex items-center justify-between">
        <h2 className="label">
          Players ({seated.length}/{s.config.maxPlayers})
        </h2>
        <span className="text-sm text-mute">{amount(s.config.startingChips, s.config.currency)} each</span>
      </div>
      <div className="mt-3 grid gap-2">
        {Array.from({ length: s.config.maxPlayers }, (_, i) => {
          const p = seated.find((x) => x.seat === i);
          return (
            <div key={i} className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${p ? 'raised' : 'inset'}`}>
              <div className="w-14 text-sm text-mute">Seat {i + 1}</div>
              {p ? (
                <>
                  <span className={`h-3 w-3 rounded-full ${p.connected ? 'bg-[#3fd18f]' : 'bg-chipred'}`} />
                  <div className="flex-1 truncate text-lg font-semibold">
                    {p.name}
                    {p.id === meId && <span className="text-mute"> (you)</span>}
                  </div>
                  <div className="num font-bold text-gold">{amount(p.stack, s.config.currency)}</div>
                  <StatusPill status={p.status} />
                </>
              ) : (
                <div className="flex-1 text-mute">Free seat</div>
              )}
            </div>
          );
        })}
      </div>
      {meId && (
        <div className="sticky bottom-0 mt-6 bg-gradient-to-t from-ink via-ink to-transparent pb-[max(16px,env(safe-area-inset-bottom))] pt-4">
          <button className="btn btn-gold w-full !min-h-[68px] !text-xl" disabled={!canStart || busy || !!s.paused} onClick={() => send('start', {}, { versioned: true })}>
            {canStart ? 'START GAME' : 'Waiting for 2 or more players…'}
          </button>
          <p className="mt-2 text-center text-sm text-mute">Anyone at the table can start. The first dealer is picked at random.</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function TurnInfo({ state: s }: { state: PublicState }) {
  const h = s.hand;
  if (!h) return null;
  if (h.result) return <div className="px-4 pb-6 text-center text-mute">{h.result.summary}</div>;
  return <div className="px-4 pb-6 text-center text-mute">{h.toAct ? `Waiting for ${name(s, h.toAct)}…` : 'Dealing…'}</div>;
}

function ActionArea({ state: s, me, send, busy }: { state: PublicState; me: PublicPlayer; send: Send; busy: boolean }) {
  const toast = useToast();
  const h = s.hand!;
  const legal = s.me!.legal;
  const cur = s.config.currency;
  const [betOpen, setBetOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: 'allin' | 'fold' | 'bet'; to?: number }>(null);
  const toCall = legal.isTurn ? legal.callAmount : Math.max(0, h.currentBet - me.streetBet);
  const result = h.result;
  const showdownPending = !!h.pendingPots && !result;
  const away = h.toAct ? s.players.find((p) => p.id === h.toAct) : null;
  const awayLong = away && !away.connected && (away.lastSeenSec ?? 9999) >= s.config.graceSeconds && (s.serverNow - h.turnStartedAt) / 1000 >= s.config.graceSeconds;

  async function move(type: string, amt?: number) {
    const r = await send('act', { move: { type, amount: amt } }, { versioned: true });
    if (r) {
      setBetOpen(false);
      if (type === 'fold') toast('You folded.', 'info');
    }
  }

  return (
    <div className="sticky bottom-0 z-20 border-t border-white/5 bg-coal/95 px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_30px_rgba(0,0,0,0.5)] backdrop-blur">
      <div className="mx-auto max-w-xl">
        {/* my numbers */}
        <div className="flex items-center gap-3">
          {s.config.cardMode === 'digital' && h.myCards.length > 0 && !result && (
            <div className="flex gap-1">
              {h.myCards.map((c) => (
                <PlayingCard key={c} card={c} size="md" dim={me.status === 'folded'} />
              ))}
            </div>
          )}
          <div className="grid flex-1 grid-cols-3 gap-2">
            <Mini label="My chips" value={amount(me.stack, cur)} gold />
            <Mini label="My bet" value={amount(me.streetBet, cur)} />
            <Mini label="To call" value={amount(result ? 0 : toCall, cur)} />
          </div>
        </div>

        <div className="mt-3">
          {result ? (
            <ResultPanel state={s} meId={me.id} send={send} busy={busy} />
          ) : showdownPending ? (
            <PhysicalShowdown state={s} meId={me.id} send={send} busy={busy} />
          ) : legal.isTurn ? (
            <>
              <div className="mb-2 text-center font-display text-xl font-semibold text-gold">Your turn</div>
              <div className="grid grid-cols-2 gap-2.5">
                <button className="btn btn-red !min-h-[62px] !text-lg" disabled={busy} onClick={() => (legal.canCheck ? setConfirm({ kind: 'fold' }) : move('fold'))}>
                  FOLD
                </button>
                {legal.canCheck ? (
                  <button className="btn btn-blue !min-h-[62px] !text-lg" disabled={busy} onClick={() => move('check')}>
                    CHECK
                  </button>
                ) : (
                  <button className="btn btn-green !min-h-[62px] !text-lg" disabled={busy || !legal.canCall} onClick={() => (legal.callIsAllIn ? setConfirm({ kind: 'allin' }) : move('call'))}>
                    {legal.callIsAllIn ? `CALL ALL-IN ${amount(legal.callAmount, cur)}` : `CALL ${amount(legal.callAmount, cur)}`}
                  </button>
                )}
                <button className="btn btn-gold !min-h-[62px] !text-lg" disabled={busy || !(legal.canBet || legal.canRaise)} onClick={() => setBetOpen(true)}>
                  {legal.canBet ? 'BET' : 'RAISE'}
                </button>
                <button className="btn btn-purple !min-h-[62px] !text-lg" disabled={busy || !legal.canAllIn || legal.callIsAllIn} onClick={() => setConfirm({ kind: 'allin' })}>
                  ALL-IN
                </button>
              </div>
            </>
          ) : (
            <div className="raised rounded-2xl px-4 py-4 text-center">
              {s.paused ? (
                <span className="text-lg text-mute">Paused</span>
              ) : h.toAct ? (
                <>
                  <div className="text-lg">
                    Waiting for <b className="text-gold">{name(s, h.toAct)}</b>
                    {me.status === 'folded' && <span className="text-mute"> · you folded</span>}
                  </div>
                  {awayLong && (
                    <button className="btn btn-dark raised mt-3 w-full" disabled={busy} onClick={() => send('awayAct', {}, { versioned: true })}>
                      {name(s, h.toAct)} is away · check or fold for them
                    </button>
                  )}
                </>
              ) : (
                <span className="text-lg text-mute">Dealing…</span>
              )}
            </div>
          )}
        </div>
      </div>

      {legal.isTurn && (
        <BetSheet
          open={betOpen}
          onClose={() => setBetOpen(false)}
          legal={legal}
          pot={h.pot}
          currency={cur}
          bigBlind={s.config.bigBlind}
          onConfirm={(to, isAllIn) => (isAllIn ? setConfirm({ kind: 'allin' }) : move(legal.canBet ? 'bet' : 'raise', to))}
        />
      )}
      <Confirm
        open={confirm?.kind === 'allin'}
        onClose={() => setConfirm(null)}
        title="Go all-in?"
        message={
          <>
            You will put in all <b className="text-gold">{amount(legal.stack, cur)}</b>. This cannot be undone.
          </>
        }
        confirmLabel="Yes, all-in"
        onConfirm={() => move(legal.callIsAllIn ? 'call' : 'allin')}
      />
      <Confirm
        open={confirm?.kind === 'fold'}
        onClose={() => setConfirm(null)}
        title="Fold for free?"
        message="Nobody has bet, so you can check without paying. Do you still want to fold?"
        confirmLabel="Fold anyway"
        tone="red"
        onConfirm={() => move('fold')}
      />
    </div>
  );
}

function Mini({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <div className="inset rounded-xl px-2 py-1.5 text-center">
      <div className="text-[0.65rem] font-bold uppercase tracking-wider text-mute">{label}</div>
      <div className={`num truncate text-lg font-extrabold ${gold ? 'text-gold' : 'text-ivory'}`}>{value}</div>
    </div>
  );
}

function ResultPanel({ state: s, meId, send, busy }: { state: PublicState; meId: string; send: Send; busy: boolean }) {
  const r = s.hand!.result!;
  const net = r.net[meId];
  const cur = s.config.currency;
  const playable = s.players.filter((p) => !p.left && p.stack > 0 && !p.sittingOut).length >= 2;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <div className="raised rounded-2xl p-4">
        <div className="text-center font-display text-xl font-semibold text-gold">Hand #{s.hand!.no} result</div>
        <div className="mt-2 text-center text-base leading-snug">{r.summary}</div>
        {net !== undefined && (
          <div className={`num mt-2 text-center text-lg font-extrabold ${net > 0 ? 'text-[#6fd6a6]' : net < 0 ? 'text-[#ff8b92]' : 'text-mute'}`}>
            You: {net > 0 ? '+' : net < 0 ? '−' : ''}
            {amount(Math.abs(net), cur)}
          </div>
        )}
      </div>
      <button className="btn btn-gold mt-3 w-full !min-h-[64px] !text-xl" disabled={busy || !playable || !!s.paused} onClick={() => send('start', {}, { versioned: true })}>
        {playable ? 'DEAL NEXT HAND' : 'Need 2 players with chips'}
      </button>
    </motion.div>
  );
}

function PhysicalShowdown({ state: s, meId, send, busy }: { state: PublicState; meId: string; send: Send; busy: boolean }) {
  const h = s.hand!;
  const pots = h.pendingPots!;
  const [picks, setPicks] = useState<string[][]>(() => pots.map(() => []));
  const prop = h.winnerProposal;
  const cur = s.config.currency;
  if (prop) {
    return (
      <div className="raised rounded-2xl p-4">
        <div className="text-center font-display text-xl text-gold">Confirm the winner</div>
        {pots.map((pot, i) => (
          <div key={i} className="mt-2 text-center text-lg">
            {i === 0 ? 'Main pot' : `Side pot ${i}`} ({amount(pot.amount, cur)}): <b>{prop.winners[i].map((id) => name(s, id)).join(' & ')}</b>
          </div>
        ))}
        <div className="mt-1 text-center text-sm text-mute">Chosen by {name(s, prop.by)}</div>
        {prop.by === meId ? (
          <div className="mt-3 text-center text-mute">Waiting for another player to confirm…</div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="btn btn-dark raised" disabled={busy} onClick={() => send('rejectWinners')}>
              Not right
            </button>
            <button className="btn btn-gold" disabled={busy} onClick={() => send('confirmWinners', {}, { versioned: true })}>
              Confirm
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="raised rounded-2xl p-4">
      <div className="text-center font-display text-xl text-gold">Showdown: who won?</div>
      <div className="mb-2 text-center text-sm text-mute">Turn your cards over, then tap the winner. Tap two names for a split pot.</div>
      {pots.map((pot, i) => (
        <div key={i} className="mt-3">
          <div className="label mb-1.5">
            {i === 0 ? 'Main pot' : `Side pot ${i}`} · {amount(pot.amount, cur)}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {pot.eligible.map((id) => {
              const on = picks[i].includes(id);
              return (
                <button key={id} className={`h-12 rounded-xl font-bold ${on ? 'btn-gold' : 'inset text-ivory'}`} onClick={() => setPicks(picks.map((p, j) => (j !== i ? p : on ? p.filter((x) => x !== id) : [...p, id])))}>
                  {name(s, id)}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <button className="btn btn-gold mt-4 w-full" disabled={busy || picks.some((p) => p.length === 0)} onClick={() => send('declareWinners', { winners: picks }, { versioned: true })}>
        Submit winner
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Proposals({ state: s, meId, send, busy }: { state: PublicState; meId: string | null; send: Send; busy: boolean }) {
  if (!s.proposals.length) return null;
  const seated = s.players.filter((p) => !p.left);
  return (
    <div className="mx-4 mb-3 grid gap-2">
      {s.proposals.map((p) => {
        const voters = p.type === 'adjustment' ? seated.filter((x) => x.id !== p.targetId) : seated;
        const needed = Math.max(1, Math.floor(voters.length / 2) + 1);
        const yes = p.approvals.filter((id) => voters.some((v) => v.id === id)).length;
        const myVote = meId ? (p.approvals.includes(meId) ? 'yes' : p.rejections.includes(meId) ? 'no' : null) : null;
        const canVote = meId && voters.some((v) => v.id === meId);
        const text =
          p.type === 'end_session'
            ? `${name(s, p.by)} wants to end the session.`
            : `${name(s, p.by)} asks to ${p.amount! > 0 ? 'give' : 'take'} ${amount(Math.abs(p.amount!), s.config.currency)} ${p.amount! > 0 ? 'to' : 'from'} ${name(s, p.targetId)}${p.reason ? ` (${p.reason})` : ''}.`;
        return (
          <div key={p.id} className="rounded-2xl border border-gold/40 bg-[#1d1910] p-4">
            <div className="flex items-start gap-3">
              <Vote className="mt-0.5 shrink-0 text-gold" />
              <div className="flex-1">
                <div className="font-semibold">{text}</div>
                <div className="text-sm text-mute">
                  {yes} of {needed} votes needed{myVote ? ` · you voted ${myVote}` : ''}
                </div>
              </div>
            </div>
            {canVote && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button className="btn btn-dark raised !min-h-[48px]" disabled={busy} onClick={() => send('vote', { proposalId: p.id, approve: false })}>
                  No
                </button>
                <button className="btn btn-gold !min-h-[48px]" disabled={busy} onClick={() => send('vote', { proposalId: p.id, approve: true })}>
                  Yes, agree
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ShareSheet({ open, onClose, state: s }: { open: boolean; onClose: () => void; state: PublicState }) {
  const toast = useToast();
  const link = useMemo(() => joinLink(s.code), [s.code]);
  async function share() {
    const text = `Join my Poker Joker table "${s.config.name}". Code: ${s.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Poker Joker', text, ...(link ? { url: link } : {}) });
      else {
        await navigator.clipboard.writeText(link ? `${text}\n${link}` : text);
        toast('Link copied. Paste it into WhatsApp or a text.', 'success');
      }
    } catch {
      /* cancelled */
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast('Join link copied.', 'success');
    } catch {
      toast('Could not copy. Read the code out instead.', 'error');
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Share table">
      <div className="text-center">
        <div className="label">Table code</div>
        <div className="mt-1 font-mono text-5xl font-bold tracking-[0.3em] text-gold">{s.code}</div>
        <p className="mt-3 text-mute">Friends open Poker Joker, tap Join a table and type this code. Or send them the link.</p>
        {link && <div className="inset mt-4 break-all rounded-xl p-3 text-sm text-ivory/80">{link}</div>}
      </div>
      <div className="mt-5 grid gap-3">
        <button className="btn btn-gold w-full" onClick={share}>
          <Share2 /> SHARE TABLE
        </button>
        <button className="btn btn-dark raised w-full" onClick={copy} disabled={!link}>
          Copy join link
        </button>
      </div>
    </Sheet>
  );
}

function PlayerDetail({ state: s, p }: { state: PublicState; p: PublicPlayer }) {
  const cur = s.config.currency;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={p.status} />
        <span className="text-sm text-mute">Seat {p.seat + 1}</span>
        <span className="text-sm text-mute">· {p.connected ? 'Online now' : p.lastSeenSec !== null ? `Last seen ${p.lastSeenSec}s ago` : 'Not seen yet'}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Chips now" value={amount(p.stack, cur)} tone="gold" />
        <Stat label="In this hand" value={amount(p.handTotal, cur)} />
        <Stat label="Total won" value={amount(p.won, cur)} tone="green" />
        <Stat label="Total lost" value={amount(p.lost, cur)} tone="red" />
        <Stat label="Bought in" value={amount(p.buyIn, cur)} />
        <Stat label="Net session" value={signed(p.net)} tone={p.net > 0 ? 'green' : p.net < 0 ? 'red' : undefined} />
      </div>
      <div className="text-sm text-mute">Hands played: {p.handsPlayed}</div>
    </div>
  );
}

function TableMenu({
  open,
  onClose,
  state: s,
  me,
  send,
  busy,
  onShare,
}: {
  open: boolean;
  onClose: () => void;
  state: PublicState;
  me: PublicPlayer | null;
  send: Send;
  busy: boolean;
  onShare: () => void;
}) {
  const [view, setView] = useState<'main' | 'history' | 'adjust' | 'rules' | 'seat'>('main');
  const [confirm, setConfirm] = useState<'leave' | 'end' | null>(null);
  const seat = getSeat(s.code);
  const inHand = !!(me && s.hand && !s.hand.result && s.hand.order.includes(me.id) && me.status !== 'folded');
  useEffect(() => {
    if (open) setView('main');
  }, [open]);

  const Item = ({ icon, label, sub, onClick, danger, disabled }: { icon: React.ReactNode; label: string; sub?: string; onClick: () => void; danger?: boolean; disabled?: boolean }) => (
    <button disabled={disabled} onClick={onClick} className={`raised flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left disabled:opacity-40 ${danger ? 'text-[#ff9aa0]' : ''}`}>
      <span className={danger ? '' : 'text-gold'}>{icon}</span>
      <span className="flex-1">
        <span className="block text-lg font-semibold">{label}</span>
        {sub && <span className="block text-sm text-mute">{sub}</span>}
      </span>
    </button>
  );

  return (
    <>
      <Sheet open={open} onClose={onClose} title={view === 'history' ? 'Table history' : view === 'adjust' ? 'Request a chip change' : view === 'rules' ? "Hold'em rules" : view === 'seat' ? 'My seat' : 'Menu'}>
        {view === 'main' && (
          <div className="grid gap-2.5">
            <Item icon={<Share2 />} label="Share table" sub={`Code ${s.code}`} onClick={onShare} />
            {me && seat && <Item icon={<KeyRound />} label="My seat" sub="Your seat PIN for switching phones" onClick={() => setView('seat')} />}
            {me &&
              (s.paused ? (
                <Item icon={<Play />} label="Resume game" onClick={() => send('resume').then(onClose)} disabled={busy} />
              ) : (
                <Item icon={<Pause />} label="Pause game" sub="Stops all betting until someone resumes" onClick={() => send('pause').then(onClose)} disabled={busy} />
              ))}
            {me &&
              (me.sittingOut ? (
                <Item icon={<UserPlus />} label="I'm back: deal me in" onClick={() => send('sitOut', { value: false }).then(onClose)} disabled={busy} />
              ) : (
                <Item icon={<UserMinus />} label="Sit out next hands" sub="Keep your seat and chips, skip dealing" onClick={() => send('sitOut', { value: true }).then(onClose)} disabled={busy} />
              ))}
            <Item icon={<History />} label="Table history" sub={`${s.handCount} hands played`} onClick={() => setView('history')} />
            <Item icon={<BarChart3 />} label="Session summary" sub="Balances, winners and every transaction" onClick={() => go(`summary/${s.code}`)} />
            {me && <Item icon={<Coins />} label="Request a chip change" sub="Re-buy or correction; others must approve" onClick={() => setView('adjust')} />}
            <Item icon={<Flag />} label="Hold'em rules" onClick={() => setView('rules')} />
            {me && <Item icon={<DoorOpen />} label="Leave table" sub={inHand ? 'Finish or fold this hand first' : 'Your chips are kept if you come back'} onClick={() => setConfirm('leave')} danger disabled={inHand || busy} />}
            {me && <Item icon={<Flag />} label="End session" sub="Needs a majority vote" onClick={() => setConfirm('end')} danger disabled={busy || s.phase === 'playing'} />}
          </div>
        )}
        {view === 'seat' && seat && (
          <div className="grid gap-4">
            <div className="inset rounded-2xl p-5 text-center">
              <div className="label">Your seat PIN</div>
              <div className="mt-1 font-mono text-5xl font-bold tracking-[0.3em] text-gold">{seat.seatPin}</div>
            </div>
            <p className="text-base text-ivory/80">
              If your phone dies, open Poker Joker on another phone, tap <b>Join a table</b>, enter code <b className="text-gold">{s.code}</b>, choose <b>Move your seat here</b> and type your nickname <b>{seat.name}</b> and this PIN. Keep it private.
            </p>
            <button className="btn btn-dark raised" onClick={() => setView('main')}>
              Back
            </button>
          </div>
        )}
        {view === 'history' && <HistoryList state={s} onBack={() => setView('main')} />}
        {view === 'adjust' && me && <AdjustForm state={s} send={send} busy={busy} onDone={onClose} />}
        {view === 'rules' && <Rules />}
      </Sheet>
      <Confirm
        open={confirm === 'leave'}
        onClose={() => setConfirm(null)}
        title="Leave the table?"
        message="Your chips stay saved under your name. You can rejoin later with the same code on this phone."
        confirmLabel="Leave table"
        tone="red"
        onConfirm={async () => {
          const r = await send('leave');
          if (r) {
            onClose();
            go('');
          }
        }}
      />
      <Confirm
        open={confirm === 'end'}
        onClose={() => setConfirm(null)}
        title="End the session?"
        message="This starts a vote. When most players agree, the game stops and final balances are locked. Nothing is deleted."
        confirmLabel="Start the vote"
        tone="red"
        onConfirm={() => send('propose', { type: 'end_session' }).then(onClose)}
      />
    </>
  );
}

function HistoryList({ state: s, onBack }: { state: PublicState; onBack: () => void }) {
  const items = [...s.history].reverse();
  return (
    <div className="grid gap-2">
      {items.length === 0 && <div className="text-mute">No hands played yet.</div>}
      {items.map((h) => (
        <div key={h.no} className="inset rounded-xl p-3">
          <div className="flex justify-between text-sm text-mute">
            <span>Hand #{h.no}</span>
            <span className="num">Pot {amount(h.pot, s.config.currency)}</span>
          </div>
          {h.board.length > 0 && (
            <div className="mt-1.5 flex gap-1">
              {h.board.map((c) => (
                <PlayingCard key={c} card={c} size="sm" />
              ))}
            </div>
          )}
          <div className="mt-1.5 text-base">{h.summary}</div>
        </div>
      ))}
      <div className="label mt-3">Recent activity</div>
      {[...s.events].reverse().map((e, i) => (
        <div key={i} className="border-b border-white/5 py-1.5 text-sm text-ivory/80">
          {e.text}
        </div>
      ))}
      <button className="btn btn-dark raised mt-2" onClick={onBack}>
        Back
      </button>
    </div>
  );
}

function AdjustForm({ state: s, send, busy, onDone }: { state: PublicState; send: Send; busy: boolean; onDone: () => void }) {
  const players = s.players.filter((p) => !p.left);
  const [target, setTarget] = useState(s.me?.id ?? players[0]?.id);
  const [amt, setAmt] = useState(s.config.startingChips);
  const [dir, setDir] = useState<1 | -1>(1);
  const [reason, setReason] = useState('Re-buy');
  return (
    <div className="grid gap-4">
      <p className="text-base text-ivory/80">Chip balances can only change through play. For a re-buy or a correction, ask here: most of the other players must approve, and it is recorded in the ledger.</p>
      <div>
        <div className="label mb-2">Player</div>
        <div className="grid grid-cols-2 gap-2">
          {players.map((p) => (
            <button key={p.id} onClick={() => setTarget(p.id)} className={`h-12 truncate rounded-xl px-2 font-bold ${target === p.id ? 'btn-gold' : 'raised text-ivory'}`}>
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setDir(1)} className={`h-12 rounded-xl font-bold ${dir === 1 ? 'btn-gold' : 'raised text-ivory'}`}>
          Add chips
        </button>
        <button onClick={() => setDir(-1)} className={`h-12 rounded-xl font-bold ${dir === -1 ? 'btn-gold' : 'raised text-ivory'}`}>
          Remove chips
        </button>
      </div>
      <input className="field num text-center !text-2xl font-bold" inputMode="numeric" value={amt} onChange={(e) => setAmt(Number(e.target.value.replace(/\D/g, '')) || 0)} aria-label="Chips" />
      <input className="field" value={reason} maxLength={100} onChange={(e) => setReason(e.target.value)} placeholder="Reason" aria-label="Reason" />
      <button className="btn btn-gold" disabled={busy || amt <= 0} onClick={() => send('propose', { type: 'adjustment', targetId: target, amount: dir * amt, reason }).then((r) => r && onDone())}>
        Ask the table to approve
      </button>
    </div>
  );
}

export { AnimatePresence };
