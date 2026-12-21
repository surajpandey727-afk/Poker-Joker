import { useEffect, useState } from 'react';
import type { PublicState } from '../engine/view';
import { api, ApiError } from '../lib/api';
import { amount, signed } from '../lib/format';
import { getSeat } from '../lib/identity';
import { go } from '../lib/router';
import { PlayingCard, Stat, TopBar } from '../components/ui';

interface Row {
  time: string;
  hand: number;
  playerId: string;
  player: string;
  type: string;
  amount: number;
  balanceAfter: number;
  note: string;
}

const TYPE_LABEL: Record<string, string> = {
  initial_allocation: 'Starting chips',
  blind: 'Blind',
  bet: 'Bet',
  call: 'Call',
  raise: 'Raise',
  fold: 'Fold',
  all_in: 'All-in',
  pot_win: 'Won pot',
  side_pot_win: 'Won side pot',
  uncalled_refund: 'Uncalled bet returned',
  adjustment: 'Approved adjustment',
};

export function Summary({ code }: { code: string }) {
  const [s, setS] = useState<PublicState | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const seat = getSeat(code);

  useEffect(() => {
    api
      .get({ action: 'summary', code, token: seat?.token })
      .then((r) => setS(r.state))
      .catch((e) => setErr(e instanceof ApiError ? e.message : 'Could not load.'));
    if (seat)
      api
        .get({ action: 'ledger', code, token: seat.token })
        .then((r) => setRows(r.rows))
        .catch(() => setRows([]));
  }, [code]);

  if (!s) {
    return (
      <div className="min-h-full">
        <TopBar title="Session summary" onBack={() => history.back()} />
        <div className="p-8 text-center text-mute">{err ?? 'Loading…'}</div>
      </div>
    );
  }
  const cur = s.config.currency;
  const players = [...s.players].sort((a, b) => b.net - a.net);
  const winner = players[0];
  const loser = players[players.length - 1];

  return (
    <div className="min-h-full">
      <TopBar title="Session summary" onBack={() => (s.phase === 'ended' ? go('') : go(`t/${code}`))} />
      <div className="mx-auto grid max-w-xl gap-6 px-4 pb-16">
        <div>
          <div className="font-display text-3xl font-semibold">{s.config.name}</div>
          <div className="text-mute">
            {new Date(s.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · {s.phase === 'ended' ? 'Finished' : 'In progress'} · Code{' '}
            <span className="font-mono text-gold">{s.code}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Hands played" value={s.handCount} />
          <Stat label="Total pots" value={amount(s.stats.totalPotted, cur)} />
          <Stat label="Largest pot" value={amount(s.stats.largestPot, cur)} tone="gold" />
          <Stat label="Chips in play" value={amount(s.chipsIssued, cur)} />
          <Stat label="Biggest winner" value={winner && winner.net > 0 ? `${winner.name} ${signed(winner.net)}` : '–'} tone="green" />
          <Stat label="Biggest loser" value={loser && loser.net < 0 ? `${loser.name} ${signed(loser.net)}` : '–'} tone="red" />
        </div>

        <section>
          <h2 className="label mb-2">Players</h2>
          <div className="surface overflow-hidden">
            <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 border-b border-white/5 px-4 py-2 text-xs font-bold uppercase tracking-wider text-mute">
              <div>Player</div>
              <div className="text-right">Start</div>
              <div className="text-right">End</div>
              <div className="text-right">Net</div>
            </div>
            {players.map((p) => (
              <div key={p.id}>
                <button onClick={() => setOpen(open === p.id ? null : p.id)} className="grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 border-b border-white/5 px-4 py-3 text-left">
                  <div className="truncate font-semibold">
                    {p.name}
                    <div className="text-xs font-normal text-mute">{open === p.id ? 'Hide transactions ▲' : 'Show transactions ▼'}</div>
                  </div>
                  <div className="num text-right text-ivory/80">{amount(p.buyIn, cur)}</div>
                  <div className="num text-right font-bold">{amount(p.stack, cur)}</div>
                  <div className={`num text-right font-extrabold ${p.net > 0 ? 'text-[#6fd6a6]' : p.net < 0 ? 'text-[#ff8b92]' : 'text-mute'}`}>{signed(p.net)}</div>
                </button>
                {open === p.id && (
                  <div className="bg-black/30 px-4 py-2">
                    {rows === null ? (
                      <div className="py-2 text-sm text-mute">{seat ? 'Loading…' : 'Join the table to see transactions.'}</div>
                    ) : (
                      rows
                        .filter((r) => r.playerId === p.id)
                        .reverse()
                        .map((r, i) => (
                          <div key={i} className="flex items-center justify-between gap-2 border-b border-white/5 py-1.5 text-sm">
                            <div className="min-w-0">
                              <div className="font-semibold">{TYPE_LABEL[r.type] ?? r.type}</div>
                              <div className="truncate text-xs text-mute">
                                {r.hand ? `Hand #${r.hand} · ` : ''}
                                {new Date(r.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                                {r.note ? ` · ${r.note}` : ''}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className={`num font-bold ${r.amount > 0 ? 'text-[#6fd6a6]' : r.amount < 0 ? 'text-[#ff8b92]' : 'text-mute'}`}>{signed(r.amount)}</div>
                              <div className="num text-xs text-mute">bal {amount(r.balanceAfter, cur)}</div>
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="label mb-2">Hands</h2>
          <div className="grid gap-2">
            {[...s.history].reverse().map((h) => (
              <div key={h.no} className="inset rounded-xl p-3">
                <div className="flex justify-between text-sm text-mute">
                  <span>Hand #{h.no}</span>
                  <span className="num">Pot {amount(h.pot, cur)}</span>
                </div>
                {h.board.length > 0 && (
                  <div className="mt-1.5 flex gap-1">
                    {h.board.map((c) => (
                      <PlayingCard key={c} card={c} size="sm" />
                    ))}
                  </div>
                )}
                <div className="mt-1.5">{h.summary}</div>
              </div>
            ))}
            {s.history.length === 0 && <div className="text-mute">No hands yet.</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
