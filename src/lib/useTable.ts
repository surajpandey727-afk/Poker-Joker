import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicState } from '../engine/view';
import { api, ApiError } from './api';
import { getSeat, newActionId } from './identity';

const POLL_MS = 1500;

export interface TableConn {
  state: PublicState | null;
  error: string | null;
  /** True when the last poll succeeded recently. */
  live: boolean;
  busy: boolean;
  lastSync: number;
  send: (action: string, params?: Record<string, unknown>, opts?: { versioned?: boolean }) => Promise<PublicState | null>;
  refresh: () => Promise<void>;
}

/**
 * Keeps this device in sync with the shared table. Polls the server for changes (cheap when nothing changed),
 * re-syncs immediately when the app comes back to the foreground or the network returns, and sends actions
 * with a unique id + the version the player was looking at, so taps are never applied twice or on a stale view.
 */
export function useTable(code: string, onNotice?: (msg: string) => void): TableConn {
  const [state, setState] = useState<PublicState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState(0);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const stateRef = useRef<PublicState | null>(null);
  const inflight = useRef(false);
  const notice = useRef(onNotice);
  notice.current = onNotice;

  const apply = useCallback((s: PublicState) => {
    // Never go backwards (a slow poll can arrive after a newer action response).
    if (stateRef.current && s.version < stateRef.current.version) return;
    stateRef.current = s;
    setState(s);
  }, []);

  const poll = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const seat = getSeat(code);
      const r = await api.get({ action: 'state', code, token: seat?.token, v: stateRef.current?.version });
      if (r.same && stateRef.current) {
        // Only presence changed: update connection dots without re-rendering everything else.
        const seen = r.seen as Record<string, number | null>;
        const s = stateRef.current;
        const players = s.players.map((p) => {
          const sec = seen[p.id];
          const connected = sec !== null && sec !== undefined && sec < 20;
          const status = p.left ? 'left' : !connected ? 'disconnected' : p.status === 'disconnected' ? (p.inHand ? 'active' : 'ready') : p.status;
          return { ...p, lastSeenSec: sec ?? null, connected, status } as typeof p;
        });
        const next = { ...s, players, serverNow: r.serverNow };
        stateRef.current = next;
        setState(next);
      } else if (r.state) {
        apply(r.state);
      }
      setError(null);
      setLastSync(Date.now());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Connection problem.');
    } finally {
      inflight.current = false;
    }
  }, [code, apply]);

  useEffect(() => {
    stateRef.current = null;
    setState(null);
    poll();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') poll();
      tick((n) => n + 1);
    }, POLL_MS);
    const wake = () => document.visibilityState === 'visible' && poll();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wake);
    };
  }, [poll]);

  const send = useCallback(
    async (action: string, params: Record<string, unknown> = {}, opts: { versioned?: boolean } = {}) => {
      const seat = getSeat(code);
      if (!seat) {
        notice.current?.('You are not seated at this table on this phone.');
        return null;
      }
      setBusy(true);
      const actionId = newActionId();
      const body = { action, code, token: seat.token, actionId, ...(opts.versioned ? { v: stateRef.current?.version } : {}), ...params };
      try {
        let r;
        try {
          r = await api.post(body);
        } catch (e) {
          // Network hiccup: retry once with the SAME action id so it can never be applied twice.
          if (e instanceof ApiError && e.code === 'network') r = await api.post(body);
          else throw e;
        }
        if (r.state) apply(r.state);
        setLastSync(Date.now());
        setError(null);
        return r.state as PublicState;
      } catch (e) {
        const msg = e instanceof ApiError ? e.message : 'Something went wrong.';
        notice.current?.(msg);
        if (e instanceof ApiError && (e.code === 'stale' || e.code === 'not_your_turn' || e.code === 'conflict')) await poll();
        return null;
      } finally {
        setBusy(false);
      }
    },
    [code, apply, poll],
  );

  const live = !error && lastSync > 0 && Date.now() - lastSync < 8000;
  return { state, error, live, busy, lastSync, send, refresh: poll };
}
