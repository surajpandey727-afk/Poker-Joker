import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import markUrl from '../assets/mark.svg';

export function LogoMark({ size = 40 }: { size?: number }) {
  return <img src={markUrl} width={size} height={size} alt="" aria-hidden className="shrink-0" />;
}

export function Wordmark({ large = false }: { large?: boolean }) {
  return (
    <div className="flex flex-col items-center">
      <div className={`font-display font-semibold tracking-[0.18em] text-ivory ${large ? 'text-[2.6rem] leading-none' : 'text-2xl'}`}>
        POKER <span className="text-gold">JOKER</span>
      </div>
    </div>
  );
}

export function TopBar({ title, onBack, right }: { title?: ReactNode; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 bg-ink/90 px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur">
      {onBack ? (
        <button onClick={onBack} className="btn btn-dark raised !min-h-[46px] !px-4 !text-base">
          ‹ Back
        </button>
      ) : (
        <a href="#/" className="flex items-center gap-2" aria-label="Poker Joker home">
          <LogoMark size={36} />
        </a>
      )}
      <div className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</div>
      {right}
    </header>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/70" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="surface relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-b-none p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-b-[22px]"
            initial={{ y: 60, opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-semibold text-ivory">{title}</h2>
              <button onClick={onClose} className="raised flex h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-mute" aria-label="Close">
                <X size={18} /> Close
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

type ToastFn = (msg: string, kind?: 'info' | 'error' | 'success') => void;
const ToastCtx = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const push = useCallback<ToastFn>((msg, kind = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-[max(12px,env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -20, opacity: 0 }}
              className={`pointer-events-auto max-w-md rounded-2xl border px-4 py-3 text-base font-semibold shadow-2xl ${
                t.kind === 'error' ? 'border-chipred/60 bg-[#2a1215] text-[#ffd9dc]' : t.kind === 'success' ? 'border-felt bg-[#10261d] text-[#d4f5e6]' : 'border-gold/40 bg-lift text-ivory'
              }`}
            >
              {t.msg}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export function LiveBadge({ live, error }: { live: boolean; error: string | null }) {
  return (
    <div
      className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold tracking-widest ${live ? 'border-felt/70 text-[#7fe0b4]' : 'border-chipred/60 text-[#ff9aa0]'}`}
      title={error ?? 'Connected'}
      role="status"
    >
      <span className={`h-2.5 w-2.5 rounded-full ${live ? 'animate-pulse bg-[#3fd18f]' : 'bg-chipred'}`} />
      {live ? 'LIVE' : 'RECONNECTING'}
    </div>
  );
}

const SUIT: Record<string, { s: string; red: boolean }> = { s: { s: '♠', red: false }, h: { s: '♥', red: true }, d: { s: '♦', red: true }, c: { s: '♣', red: false } };

export function PlayingCard({ card, size = 'md', hidden = false, dim = false }: { card?: string; size?: 'sm' | 'md' | 'lg'; hidden?: boolean; dim?: boolean }) {
  const dims = size === 'lg' ? 'h-[88px] w-[62px] text-[1.6rem]' : size === 'md' ? 'h-[64px] w-[46px] text-xl' : 'h-[44px] w-[32px] text-sm';
  if (!card || hidden) {
    return (
      <div className={`${dims} rounded-lg border border-gold/40 bg-[repeating-linear-gradient(45deg,#1c1f23_0_6px,#15181b_6px_12px)] shadow-lg`} aria-label="Face-down card">
        <div className="flex h-full items-center justify-center text-gold/50">♠</div>
      </div>
    );
  }
  const rank = card[0] === 'T' ? '10' : card[0];
  const suit = SUIT[card[1]];
  return (
    <motion.div
      initial={{ rotateY: 90, opacity: 0 }}
      animate={{ rotateY: 0, opacity: dim ? 0.45 : 1 }}
      transition={{ duration: 0.25 }}
      className={`${dims} flex flex-col items-center justify-center rounded-lg border border-black/10 bg-[#f7f3ea] font-bold leading-none shadow-[0_6px_14px_rgba(0,0,0,0.45)] ${suit.red ? 'text-[#c0262f]' : 'text-[#16181a]'}`}
      aria-label={`${rank} of ${{ s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[card[1]]}`}
    >
      <span>{rank}</span>
      <span className="mt-0.5">{suit.s}</span>
    </motion.div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'gold' | 'green' | 'red' }) {
  const color = tone === 'gold' ? 'text-gold' : tone === 'green' ? 'text-[#6fd6a6]' : tone === 'red' ? 'text-[#ff8b92]' : 'text-ivory';
  return (
    <div className="inset rounded-2xl px-4 py-3">
      <div className="label">{label}</div>
      <div className={`num mt-1 text-2xl font-extrabold ${color}`}>{value}</div>
    </div>
  );
}

export function Confirm({
  open,
  title,
  message,
  confirmLabel,
  tone = 'gold',
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  tone?: 'gold' | 'red';
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="mb-6 text-lg text-ivory/90">{message}</div>
      <div className="grid grid-cols-2 gap-3">
        <button className="btn btn-dark raised" onClick={onClose}>
          Cancel
        </button>
        <button
          className={`btn ${tone === 'red' ? 'btn-red' : 'btn-gold'}`}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}
