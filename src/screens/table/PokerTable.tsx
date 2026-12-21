import { AnimatePresence, motion } from 'framer-motion';
import type { PublicPlayer, PublicState } from '../../engine/view';
import { amount, initials } from '../../lib/format';
import { PlayingCard } from '../../components/ui';

const STATUS_LABEL: Record<string, string> = {
  waiting: 'Sitting out',
  ready: 'Ready',
  active: 'Active',
  folded: 'Folded',
  'all-in': 'All-in',
  disconnected: 'Away',
  left: 'Left',
  out: 'No chips',
};

const STATUS_STYLE: Record<string, string> = {
  waiting: 'text-mute border-white/10',
  ready: 'text-[#7fe0b4] border-felt/60',
  active: 'text-ivory border-white/15',
  folded: 'text-mute border-white/10',
  'all-in': 'text-[#d6b7ff] border-chippurple/70',
  disconnected: 'text-[#ff9aa0] border-chipred/50',
  left: 'text-mute border-white/10',
  out: 'text-mute border-white/10',
};

const AVATAR_COLORS = ['#b8323a', '#2f5fa8', '#6b3fa0', '#1f5c45', '#9c7a38', '#3d6f7a', '#8a3d6b', '#5a6b2f'];

export function StatusPill({ status }: { status: string }) {
  return <span className={`rounded-full border px-2 py-0.5 text-[0.7rem] font-bold uppercase tracking-wider ${STATUS_STYLE[status] ?? ''}`}>{STATUS_LABEL[status] ?? status}</span>;
}

function Badge({ children, tone }: { children: string; tone: 'gold' | 'blue' | 'red' }) {
  const c = tone === 'gold' ? 'bg-ivory text-ink border-gold' : tone === 'blue' ? 'bg-chipblue text-white border-[#6f97d6]' : 'bg-chipred text-white border-[#e07b81]';
  return <span className={`flex h-6 min-w-6 items-center justify-center rounded-full border-2 px-1 text-[0.65rem] font-extrabold shadow ${c}`}>{children}</span>;
}

export function PokerTable({ state, meId, onSeat }: { state: PublicState; meId: string | null; onSeat: (p: PublicPlayer) => void }) {
  const hand = state.hand;
  const seated = state.players.filter((p) => !p.left).sort((a, b) => a.seat - b.seat);
  // Rotate so this device's player sits at the bottom centre.
  const meIdx = Math.max(0, seated.findIndex((p) => p.id === meId));
  const ordered = [...seated.slice(meIdx), ...seated.slice(0, meIdx)];
  const n = Math.max(ordered.length, 2);
  const cur = currency(state);
  const showResult = hand?.result;

  return (
    <div className="relative mx-auto aspect-[3/4] max-h-[62vh] w-full max-w-[560px] sm:aspect-[4/3] sm:max-w-[820px]">
      <div className="felt absolute inset-x-[13%] inset-y-[14%] rounded-[50%] sm:inset-x-[11%] sm:inset-y-[16%]">
        <div className="absolute inset-[7%] rounded-[50%] border border-gold/15" />
      </div>
      {/* centre */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
        <div className="font-display text-sm tracking-[0.3em] text-gold/80">{hand ? streetLabel(hand.street, !!showResult) : 'WAITING'}</div>
        <div className="flex items-center gap-2 rounded-full bg-black/45 px-4 py-1.5 shadow-inner">
          <Chips />
          <span className="label !text-[0.7rem] !text-ivory/70">Pot</span>
          <span className="num text-2xl font-extrabold text-ivory">{amount(hand ? (showResult ? showResult.pots.reduce((s, p) => s + p.amount, 0) : hand.pot) : 0, cur)}</span>
        </div>
        {state.config.cardMode === 'digital' && hand && (
          <div className="flex gap-1">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i}>{hand.board[i] ? <PlayingCard card={hand.board[i]} size="sm" /> : <div className="h-[44px] w-[32px] rounded-lg border border-dashed border-white/10" />}</div>
            ))}
          </div>
        )}
      </div>
      {/* seats */}
      {ordered.map((p, i) => {
        const angle = (Math.PI / 2) + (i * 2 * Math.PI) / n;
        const x = 50 + 41 * Math.cos(angle);
        const y = 50 + 42 * Math.sin(angle);
        const bx = 50 + 25 * Math.cos(angle);
        const by = 50 + 23 * Math.sin(angle);
        const toAct = hand?.toAct === p.id && !hand.result;
        const isMe = p.id === meId;
        const won = showResult?.pots.reduce((s, pot) => s + (pot.shares?.[p.id] ?? 0), 0) ?? 0;
        const shown = showResult?.shown?.[p.id];
        return (
          <div key={p.id}>
            <AnimatePresence>
              {p.streetBet > 0 && !showResult && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-black/60 py-0.5 pl-1 pr-2.5"
                  style={{ left: `${bx}%`, top: `${by}%` }}
                >
                  <Chips small />
                  <span className="num text-sm font-bold">{amount(p.streetBet, cur)}</span>
                </motion.div>
              )}
              {won > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-gold bg-ink/90 px-2.5 py-0.5 text-sm font-extrabold text-gold"
                  style={{ left: `${bx}%`, top: `${by}%` }}
                >
                  +{amount(won, cur)}
                </motion.div>
              )}
            </AnimatePresence>
            <button
              onClick={() => onSeat(p)}
              className="absolute z-10 flex w-[92px] -translate-x-1/2 -translate-y-1/2 flex-col items-center sm:w-[110px]"
              style={{ left: `${x}%`, top: `${y}%` }}
              aria-label={`${p.name}, ${p.stack} chips, ${STATUS_LABEL[p.status]}`}
            >
              <div className="relative">
                <motion.div
                  animate={toAct ? { boxShadow: ['0 0 0 0 rgba(201,164,92,0.9)', '0 0 0 10px rgba(201,164,92,0)'] } : { boxShadow: '0 0 0 0 rgba(0,0,0,0)' }}
                  transition={toAct ? { repeat: Infinity, duration: 1.3 } : {}}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border-2 text-base font-extrabold text-white sm:h-14 sm:w-14 ${toAct ? 'border-gold' : isMe ? 'border-ivory/70' : 'border-white/15'} ${p.status === 'folded' || p.status === 'left' ? 'opacity-45' : ''}`}
                  style={{ background: AVATAR_COLORS[p.seat % AVATAR_COLORS.length] }}
                >
                  {initials(p.name)}
                </motion.div>
                <span className={`absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-ink ${p.connected ? 'bg-[#3fd18f]' : 'bg-chipred'}`} title={p.connected ? 'Online' : 'Offline'} />
                <div className="absolute -bottom-2 -left-3 flex gap-0.5">
                  {hand && hand.dealerId === p.id && <Badge tone="gold">D</Badge>}
                  {hand && !hand.result && hand.sbId === p.id && <Badge tone="blue">SB</Badge>}
                  {hand && !hand.result && hand.bbId === p.id && <Badge tone="red">BB</Badge>}
                </div>
              </div>
              <div className={`mt-1.5 w-full rounded-xl px-1.5 py-1 text-center ${toAct ? 'bg-gold/20 ring-1 ring-gold' : 'bg-black/55'}`}>
                <div className="truncate text-[0.8rem] font-semibold leading-tight">{isMe ? `${p.name} (you)` : p.name}</div>
                <div className="num text-[0.95rem] font-extrabold leading-tight text-gold">{amount(p.stack, cur)}</div>
              </div>
              {shown && (
                <div className="mt-1 flex gap-0.5">
                  {shown.map((c) => (
                    <PlayingCard key={c} card={c} size="sm" />
                  ))}
                </div>
              )}
              {shown && showResult?.handNames[p.id] && <div className="mt-0.5 rounded bg-black/60 px-1.5 text-[0.65rem] font-semibold text-ivory/90">{showResult.handNames[p.id]}</div>}
              {!shown && (p.status === 'folded' || p.status === 'all-in' || p.status === 'disconnected') && (
                <div className="mt-1">
                  <StatusPill status={p.status} />
                </div>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function currency(state: PublicState): string {
  return state.config.currency;
}

function streetLabel(s: string, done: boolean): string {
  if (done) return 'HAND OVER';
  return { preflop: 'PRE-FLOP', flop: 'FLOP', turn: 'TURN', river: 'RIVER', showdown: 'SHOWDOWN' }[s] ?? s.toUpperCase();
}

export function Chips({ small = false }: { small?: boolean }) {
  const s = small ? 14 : 18;
  return (
    <svg width={s} height={s} viewBox="0 0 20 20" aria-hidden>
      <circle cx="10" cy="10" r="9" fill="#b8323a" stroke="#f3efe5" strokeWidth="1.5" strokeDasharray="3 2.6" />
      <circle cx="10" cy="10" r="5" fill="#8f2229" stroke="#f3efe5" strokeOpacity="0.6" strokeWidth="0.8" />
    </svg>
  );
}
