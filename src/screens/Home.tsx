import { motion } from 'framer-motion';
import { BookOpen, ChevronRight, HandCoins, LogIn, Plus, Scale, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { getSeats, profileAuth } from '../lib/identity';
import { amount, money, signed, timeAgo } from '../lib/format';
import { go } from '../lib/router';
import { LogoMark, Sheet, Wordmark } from '../components/ui';
import { HowToPlay, Rules } from './Rules';

interface RecentTable {
  code: string;
  name: string;
  phase: string;
  players: number;
  myStack: number | null;
  myNet: number | null;
  currency: string;
  updatedAt: number;
}

export function Home() {
  const [tables, setTables] = useState<RecentTable[] | null>(null);
  const [loans, setLoans] = useState<any[] | null>(null);
  const [sheet, setSheet] = useState<'how' | 'rules' | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const auth = profileAuth();
    api
      .get({ action: 'myTables', ...auth })
      .then((r) => setTables(r.tables))
      .catch(() => {
        setOffline(true);
        // Fall back to what this phone remembers.
        setTables(
          Object.values(getSeats())
            .sort((a, b) => b.joinedAt - a.joinedAt)
            .map((s) => ({ code: s.code, name: s.tableName, phase: '', players: 0, myStack: null, myNet: null, currency: 'chips', updatedAt: s.joinedAt })),
        );
      });
    api
      .get({ action: 'loans', ...auth })
      .then((r) => setLoans(r.loans))
      .catch(() => setLoans([]));
  }, []);

  const outstanding = (loans ?? []).filter((l) => l.figures.outstanding > 0);

  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col px-5 pb-12 pt-[max(28px,env(safe-area-inset-top))]">
      <div className="flex justify-end">
        <a href="#/settings" className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-mute" aria-label="Settings">
          <Settings size={18} /> Settings
        </a>
      </div>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-2 flex flex-col items-center text-center">
        <LogoMark size={104} />
        <div className="mt-5">
          <Wordmark large />
        </div>
        <p className="mt-3 text-lg text-mute">Your table. Your chips. Your game.</p>
      </motion.div>

      <div className="mt-9 grid gap-4">
        <button className="btn btn-gold !min-h-[76px] !text-xl" onClick={() => go('create')}>
          <Plus size={26} strokeWidth={2.5} /> CREATE A TABLE
        </button>
        <button className="btn btn-dark raised !min-h-[76px] !text-xl" onClick={() => go('join')}>
          <LogIn size={24} className="text-gold" /> JOIN A TABLE
        </button>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <button className="btn btn-dark raised !justify-start !text-base" onClick={() => setSheet('how')}>
          <BookOpen size={20} className="text-gold" /> How to play
        </button>
        <button className="btn btn-dark raised !justify-start !text-base" onClick={() => setSheet('rules')}>
          <Scale size={20} className="text-gold" /> Hold'em rules
        </button>
      </div>

      <section className="mt-9">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="label">Your recent tables</h2>
          {offline && <span className="text-xs text-mute">offline</span>}
        </div>
        {tables === null ? (
          <div className="inset rounded-2xl p-5 text-mute">Loading…</div>
        ) : tables.length === 0 ? (
          <div className="inset rounded-2xl p-5 text-mute">No tables yet. Create one or join with a code.</div>
        ) : (
          <div className="grid gap-3">
            {tables.slice(0, 8).map((t) => (
              <button key={t.code} onClick={() => go(t.phase === 'ended' ? `summary/${t.code}` : `t/${t.code}`)} className="raised flex items-center gap-4 rounded-2xl px-4 py-4 text-left">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-lg font-semibold">{t.name}</div>
                  <div className="text-sm text-mute">
                    <span className="font-mono tracking-widest text-gold/90">{t.code}</span>
                    {t.phase === 'ended' ? ' · Finished' : t.players ? ` · ${t.players} seated` : ''} · {timeAgo(t.updatedAt)}
                  </div>
                </div>
                {t.myStack !== null && (
                  <div className="text-right">
                    <div className="num text-lg font-bold">{amount(t.myStack, t.currency)}</div>
                    <div className={`num text-sm font-semibold ${t.myNet! > 0 ? 'text-[#6fd6a6]' : t.myNet! < 0 ? 'text-[#ff8b92]' : 'text-mute'}`}>{signed(t.myNet!)}</div>
                  </div>
                )}
                <ChevronRight className="text-mute" />
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="mt-9">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="label">Your outstanding loans</h2>
          <a href="#/loans" className="text-sm font-semibold text-gold">
            Open Loans ›
          </a>
        </div>
        {loans === null ? (
          <div className="inset rounded-2xl p-5 text-mute">Loading…</div>
        ) : outstanding.length === 0 ? (
          <button onClick={() => go('loans')} className="inset flex w-full items-center gap-3 rounded-2xl p-5 text-left text-mute">
            <HandCoins className="text-gold" /> No outstanding loans. Tap to record one.
          </button>
        ) : (
          <div className="grid gap-3">
            {outstanding.map((l) => (
              <button key={l.id} onClick={() => go(`loans/${l.id}`)} className="raised flex items-center gap-3 rounded-2xl px-4 py-4 text-left">
                <HandCoins className="text-gold" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{l.myRole === 'lender' ? `${l.borrowerName} owes you` : `You owe ${l.lenderName}`}</div>
                  <div className="text-sm text-mute">of {money(l.figures.totalDue, l.currency)} total</div>
                </div>
                <div className={`num text-lg font-bold ${l.myRole === 'lender' ? 'text-[#6fd6a6]' : 'text-[#ff8b92]'}`}>{money(l.figures.outstanding, l.currency)}</div>
              </button>
            ))}
          </div>
        )}
      </section>

      <Sheet open={sheet === 'how'} onClose={() => setSheet(null)} title="How to play">
        <HowToPlay />
      </Sheet>
      <Sheet open={sheet === 'rules'} onClose={() => setSheet(null)} title="Texas Hold'em rules">
        <Rules />
      </Sheet>
    </div>
  );
}
