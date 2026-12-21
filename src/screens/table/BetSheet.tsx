import { Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Legal } from '../../engine/game';
import { amount as fmt } from '../../lib/format';
import { Sheet } from '../../components/ui';

/**
 * Bet / raise panel: big number, synced slider + number input, quick sizes, and a clear
 * preview of what will be put in. The confirm button is disabled for any invalid amount.
 */
export function BetSheet({
  open,
  onClose,
  legal,
  pot,
  currency,
  bigBlind,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  legal: Legal;
  pot: number;
  currency: string;
  bigBlind: number;
  onConfirm: (to: number, isAllIn: boolean) => void;
}) {
  const { minTo, maxTo, streetBet, currentBet, callAmount } = legal;
  const [to, setTo] = useState(minTo);
  const [text, setText] = useState(String(minTo));
  useEffect(() => {
    if (open) {
      setTo(minTo);
      setText(String(minTo));
    }
  }, [open, minTo]);

  const isBet = currentBet === 0;
  const step = Math.max(1, Math.min(bigBlind, Math.floor((maxTo - minTo) / 50) || 1));
  const valid = Number.isInteger(to) && to >= minTo && to <= maxTo;
  const putIn = to - streetBet;
  const allIn = to === maxTo;

  const quick = useMemo(() => {
    // Pot-sized raise = call, then raise by the size of the pot after calling.
    const potAfterCall = pot + callAmount;
    const options: { label: string; to: number }[] = [];
    const add = (label: string, v: number) => {
      const c = Math.max(minTo, Math.min(maxTo, Math.round(v)));
      if (!options.some((o) => o.to === c)) options.push({ label, to: c });
    };
    add('Minimum', minTo);
    add('½ pot', currentBet + potAfterCall / 2);
    add('¾ pot', currentBet + (potAfterCall * 3) / 4);
    add('Pot', currentBet + potAfterCall);
    add('All-in', maxTo);
    return options;
  }, [pot, callAmount, currentBet, minTo, maxTo]);

  function set(v: number) {
    const c = Math.max(minTo, Math.min(maxTo, Math.round(v)));
    setTo(c);
    setText(String(c));
  }

  const fill = maxTo > minTo ? ((to - minTo) / (maxTo - minTo)) * 100 : 100;
  const typed = Number(text);
  const typedProblem =
    text === '' ? 'Enter an amount.' : !Number.isInteger(typed) ? 'Whole numbers only.' : typed < minTo ? `The minimum is ${fmt(minTo, currency)}.` : typed > maxTo ? `You only have ${fmt(maxTo, currency)}.` : null;

  return (
    <Sheet open={open} onClose={onClose} title={isBet ? 'Bet' : 'Raise'}>
      <div className="text-center">
        <div className="label">{isBet ? 'Bet amount' : 'Raise to'}</div>
        <div className="num mt-1 font-display text-6xl font-bold text-gold">{fmt(valid ? to : Math.max(minTo, Math.min(maxTo, typed || minTo)), currency)}</div>
      </div>

      <div className="mt-5 flex items-center gap-2">
        <button className="btn btn-dark raised !min-h-[56px] !w-[56px] !px-0" onClick={() => set(to - step)} disabled={to <= minTo} aria-label="Less">
          <Minus />
        </button>
        <input
          className="field num text-center !text-2xl font-bold"
          inputMode="numeric"
          aria-label="Amount"
          value={text}
          onChange={(e) => {
            const t = e.target.value.replace(/[^\d]/g, '');
            setText(t);
            const n = Number(t);
            if (t !== '' && n >= minTo && n <= maxTo) setTo(n);
          }}
          onBlur={() => set(Number(text) || minTo)}
        />
        <button className="btn btn-dark raised !min-h-[56px] !w-[56px] !px-0" onClick={() => set(to + step)} disabled={to >= maxTo} aria-label="More">
          <Plus />
        </button>
      </div>
      {typedProblem && <div className="mt-2 text-center text-sm font-semibold text-[#ff9aa0]">{typedProblem}</div>}

      <div className="mt-4">
        <input
          type="range"
          className="gold-range"
          min={minTo}
          max={maxTo}
          step={1}
          value={to}
          onChange={(e) => set(Number(e.target.value))}
          style={{ ['--fill' as any]: `${fill}%` }}
          aria-label="Amount slider"
        />
        <div className="num flex justify-between text-sm text-mute">
          <span>Min {fmt(minTo, currency)}</span>
          <span>Max {fmt(maxTo, currency)}</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {quick.map((q) => (
          <button key={q.label} onClick={() => set(q.to)} className={`h-12 rounded-xl text-sm font-bold ${to === q.to ? 'btn-gold' : 'raised text-ivory'}`}>
            {q.label}
          </button>
        ))}
      </div>

      <div className="inset mt-5 grid grid-cols-2 gap-2 rounded-2xl p-4 text-base">
        <div className="text-mute">You put in now</div>
        <div className="num text-right font-bold">{fmt(Math.max(0, putIn), currency)}</div>
        <div className="text-mute">Your total bet this round</div>
        <div className="num text-right font-bold">{fmt(to, currency)}</div>
        <div className="text-mute">Left in front of you</div>
        <div className="num text-right font-bold">{fmt(Math.max(0, legal.stack - putIn), currency)}</div>
      </div>

      <button className={`btn mt-5 w-full !min-h-[64px] !text-xl ${allIn ? 'btn-purple' : 'btn-gold'}`} disabled={!valid || !!typedProblem} onClick={() => onConfirm(to, allIn)}>
        {allIn ? `ALL-IN ${fmt(to, currency)}` : `${isBet ? 'BET' : 'RAISE TO'} ${fmt(to, currency)}`}
      </button>
    </Sheet>
  );
}
