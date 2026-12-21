import { Minus, Plus } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '../lib/api';
import { getProfile, profileAuth, saveSeat, setProfileName } from '../lib/identity';
import { go } from '../lib/router';
import { TopBar, useToast } from '../components/ui';

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <div className="label mb-2">{label}</div>
      {children}
      {hint && <div className="mt-1.5 text-sm text-mute">{hint}</div>}
    </label>
  );
}

function Stepper({ value, onChange, min, max, step }: { value: number; onChange: (n: number) => void; min: number; max: number; step: number }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" className="btn btn-dark raised !min-h-[54px] !w-[54px] !px-0" onClick={() => onChange(Math.max(min, value - step))} aria-label="Decrease">
        <Minus />
      </button>
      <input className="field num text-center !text-xl font-bold" inputMode="numeric" value={value} onChange={(e) => onChange(Math.min(max, Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0)))} />
      <button type="button" className="btn btn-dark raised !min-h-[54px] !w-[54px] !px-0" onClick={() => onChange(Math.min(max, value + step))} aria-label="Increase">
        <Plus />
      </button>
    </div>
  );
}

export function CreateTable() {
  const toast = useToast();
  const [name, setName] = useState(getProfile().name);
  const [table, setTable] = useState('Poker Night');
  const [maxPlayers, setMax] = useState(8);
  const [chips, setChips] = useState(1000);
  const [sb, setSb] = useState(10);
  const [bb, setBb] = useState(20);
  const [currency, setCurrency] = useState('chips');
  const [pin, setPin] = useState('');
  const [cardMode, setCardMode] = useState<'digital' | 'physical'>('digital');
  const [busy, setBusy] = useState(false);

  const problems: string[] = [];
  if (!name.trim()) problems.push('Enter your nickname.');
  if (sb > bb) problems.push('The small blind cannot be bigger than the big blind.');
  if (bb > chips) problems.push('The big blind cannot be more than the starting chips.');
  if (sb < 1 || bb < 1 || chips < 1) problems.push('Chips and blinds must be at least 1.');
  if (pin && !/^\d{4,8}$/.test(pin)) problems.push('The PIN must be 4 to 8 digits.');

  async function submit() {
    if (problems.length) return toast(problems[0], 'error');
    setBusy(true);
    try {
      setProfileName(name.trim());
      const r = await api.post({
        action: 'createTable',
        ...profileAuth(),
        name: name.trim(),
        config: { name: table.trim() || 'Poker Night', maxPlayers, startingChips: chips, smallBlind: sb, bigBlind: bb, currency, pin, cardMode, graceSeconds: 300 },
      });
      saveSeat({ code: r.code, token: r.token, playerId: r.playerId, seatPin: r.seatPin, name: name.trim(), tableName: table, joinedAt: Date.now() });
      go(`t/${r.code}/new`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not create the table.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-full">
      <TopBar title="Create a table" onBack={() => go('')} />
      <div className="mx-auto grid max-w-xl gap-6 px-5 pb-16 pt-2">
        <Field label="Your nickname">
          <input className="field" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="e.g. Suraj" autoComplete="nickname" />
        </Field>
        <Field label="Table name">
          <input className="field" value={table} maxLength={40} onChange={(e) => setTable(e.target.value)} />
        </Field>
        <Field label="Starting chips per player">
          <Stepper value={chips} onChange={setChips} min={1} max={1_000_000} step={100} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Small blind">
            <input className="field num text-center !text-xl font-bold" inputMode="numeric" value={sb} onChange={(e) => setSb(Number(e.target.value.replace(/\D/g, '')) || 0)} />
          </Field>
          <Field label="Big blind">
            <input className="field num text-center !text-xl font-bold" inputMode="numeric" value={bb} onChange={(e) => setBb(Number(e.target.value.replace(/\D/g, '')) || 0)} />
          </Field>
        </div>
        <Field label="Maximum players">
          <div className="grid grid-cols-7 gap-1.5">
            {[2, 3, 4, 5, 6, 7, 8].map((n) => (
              <button key={n} type="button" onClick={() => setMax(n)} className={`h-12 rounded-xl text-lg font-bold ${maxPlayers === n ? 'btn-gold' : 'raised text-ivory'}`}>
                {n}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Show amounts as" hint="Chips are just counters. Choose £ or $ only if you want amounts to look like money.">
          <div className="grid grid-cols-4 gap-2">
            {['chips', '£', '$', '€'].map((c) => (
              <button key={c} type="button" onClick={() => setCurrency(c)} className={`h-12 rounded-xl text-lg font-bold ${currency === c ? 'btn-gold' : 'raised text-ivory'}`}>
                {c === 'chips' ? 'Chips' : c}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Cards" hint={cardMode === 'digital' ? 'Each phone shows its own two cards; the app deals and picks the winner.' : 'Deal real cards at the table. The app tracks chips; players tap who won at showdown.'}>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setCardMode('digital')} className={`h-14 rounded-xl text-base font-bold ${cardMode === 'digital' ? 'btn-gold' : 'raised text-ivory'}`}>
              App deals cards
            </button>
            <button type="button" onClick={() => setCardMode('physical')} className={`h-14 rounded-xl text-base font-bold ${cardMode === 'physical' ? 'btn-gold' : 'raised text-ivory'}`}>
              Real cards
            </button>
          </div>
        </Field>
        <Field label="Table PIN (optional)" hint="Players will need this PIN to join.">
          <input className="field num tracking-[0.3em]" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="None" />
        </Field>
        {problems.length > 0 && name && <div className="rounded-xl border border-chipred/50 bg-[#2a1215] px-4 py-3 text-[#ffd0d4]">{problems[0]}</div>}
        <button className="btn btn-gold !min-h-[64px] !text-xl" disabled={busy} onClick={submit}>
          {busy ? 'Creating…' : 'CREATE TABLE'}
        </button>
      </div>
    </div>
  );
}

interface Info {
  code: string;
  name: string;
  phase: string;
  hasPin: boolean;
  config: { maxPlayers: number; startingChips: number; smallBlind: number; bigBlind: number; currency: string };
  seats: { seat: number; name: string | null; connected: boolean }[];
}

export function JoinTable({ initialCode }: { initialCode?: string }) {
  const toast = useToast();
  const [code, setCode] = useState((initialCode ?? '').toUpperCase());
  const [name, setName] = useState(getProfile().name);
  const [pin, setPin] = useState('');
  const [info, setInfo] = useState<Info | null>(null);
  const [seat, setSeat] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [reclaim, setReclaim] = useState(false);
  const [seatPin, setSeatPin] = useState('');

  useEffect(() => {
    setInfo(null);
    setSeat(null);
    if (code.length !== 6) return;
    let stop = false;
    api
      .get({ action: 'tableInfo', code })
      .then((r) => !stop && setInfo(r as any))
      .catch((e) => !stop && toast(e instanceof ApiError ? e.message : 'Table not found.', 'error'));
    return () => {
      stop = true;
    };
  }, [code, toast]);

  async function join() {
    if (!name.trim()) return toast('Enter your nickname.', 'error');
    setBusy(true);
    try {
      setProfileName(name.trim());
      const r = reclaim
        ? await api.post({ action: 'reclaimSeat', ...profileAuth(), code, name: name.trim(), seatPin })
        : await api.post({ action: 'joinTable', ...profileAuth(), code, name: name.trim(), pin, seat: seat ?? undefined });
      const me = r.state.players.find((p: any) => p.id === r.playerId);
      saveSeat({ code, token: r.token, playerId: r.playerId, seatPin: r.seatPin, name: me?.name ?? name.trim(), tableName: r.state.config.name, joinedAt: Date.now() });
      if (r.reconnected) toast('Welcome back. Your seat and chips were kept.', 'success');
      go(`t/${code}`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not join.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const free = info?.seats.filter((s) => !s.name).length ?? 0;

  return (
    <div className="min-h-full">
      <TopBar title="Join a table" onBack={() => go('')} />
      <div className="mx-auto grid max-w-xl gap-6 px-5 pb-16 pt-2">
        <Field label="Table code">
          <input
            className="field text-center font-mono !text-3xl font-bold uppercase tracking-[0.4em] !min-h-[72px]"
            value={code}
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            placeholder="ABC123"
          />
        </Field>
        {info && (
          <div className="surface p-4">
            <div className="flex items-baseline justify-between">
              <div className="text-xl font-semibold">{info.name}</div>
              <div className="text-sm text-mute">
                {info.config.smallBlind}/{info.config.bigBlind} blinds
              </div>
            </div>
            <div className="mt-1 text-sm text-mute">
              {info.phase === 'ended' ? 'This session has finished.' : `${free} of ${info.config.maxPlayers} seats free · ${info.config.startingChips.toLocaleString('en-GB')} starting chips`}
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {info.seats.map((s) => (
                <button
                  key={s.seat}
                  disabled={!!s.name}
                  onClick={() => setSeat(seat === s.seat ? null : s.seat)}
                  className={`flex h-16 flex-col items-center justify-center rounded-xl text-xs font-semibold ${s.name ? 'inset text-ivory/80' : seat === s.seat ? 'btn-gold' : 'raised text-mute'}`}
                >
                  <span className="text-[0.7rem] opacity-70">Seat {s.seat + 1}</span>
                  <span className="max-w-full truncate px-1 text-sm">{s.name ?? (seat === s.seat ? 'Mine' : 'Free')}</span>
                </button>
              ))}
            </div>
            <div className="mt-2 text-sm text-mute">Tap a free seat to choose it, or we'll pick one for you.</div>
          </div>
        )}
        <Field label="Your nickname">
          <input className="field" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya" autoComplete="nickname" />
        </Field>
        {info?.hasPin && !reclaim && (
          <Field label="Table PIN">
            <input className="field num tracking-[0.3em]" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        {reclaim && (
          <Field label="Your seat PIN" hint="Shown on your old phone under Menu → My seat. Use the same nickname you played with.">
            <input className="field num tracking-[0.3em]" inputMode="numeric" maxLength={4} value={seatPin} onChange={(e) => setSeatPin(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        <button className="btn btn-gold !min-h-[64px] !text-xl" disabled={busy || code.length !== 6 || !info || info.phase === 'ended'} onClick={join}>
          {busy ? 'Joining…' : reclaim ? 'MOVE MY SEAT TO THIS PHONE' : 'JOIN TABLE'}
        </button>
        {info?.phase === 'ended' && (
          <button className="btn btn-dark raised" onClick={() => go(`summary/${code}`)}>
            View session summary
          </button>
        )}
        <button className="text-center text-base font-semibold text-gold underline-offset-4 hover:underline" onClick={() => setReclaim(!reclaim)}>
          {reclaim ? 'Join as a new player instead' : 'Already playing on another phone? Move your seat here'}
        </button>
      </div>
    </div>
  );
}
