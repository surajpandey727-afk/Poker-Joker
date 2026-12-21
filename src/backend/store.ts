/**
 * Storage abstraction. Implemented by Google Sheets (Apps Script) in production
 * and by an in-memory map for local development and tests. All methods are synchronous
 * because Apps Script is synchronous.
 */
export interface Store {
  /** Run fn while holding the global write lock (serialises every write). */
  withLock<T>(fn: () => T): T;
  get<T = unknown>(key: string): T | null;
  put(key: string, value: unknown): void;
  /** Append rows to an append-only log sheet (Ledger, Events, LoanEvents). */
  append(sheet: LogSheet, rows: (string | number)[][]): void;
  /** Rows of a log sheet whose first column equals key. */
  query(sheet: LogSheet, key: string): (string | number)[][];
  touch(code: string, playerId: string, now: number): void;
  presence(code: string, playerIds: string[]): Record<string, number>;
}

export type LogSheet = 'Ledger' | 'Events' | 'LoanEvents';

export const LOG_HEADERS: Record<LogSheet, string[]> = {
  Ledger: ['table', 'time', 'hand', 'player_id', 'player', 'type', 'amount', 'balance_after', 'note'],
  Events: ['table', 'time', 'hand', 'type', 'player_id', 'text'],
  LoanEvents: ['loan_id', 'time', 'by', 'type', 'amount', 'text'],
};

export class MemoryStore implements Store {
  kv = new Map<string, string>();
  logs: Record<LogSheet, (string | number)[][]> = { Ledger: [], Events: [], LoanEvents: [] };
  seen = new Map<string, number>();
  private locked = false;

  withLock<T>(fn: () => T): T {
    if (this.locked) throw new Error('Re-entrant lock');
    this.locked = true;
    try {
      return fn();
    } finally {
      this.locked = false;
    }
  }
  get<T>(key: string): T | null {
    const v = this.kv.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }
  put(key: string, value: unknown): void {
    this.kv.set(key, JSON.stringify(value));
  }
  append(sheet: LogSheet, rows: (string | number)[][]): void {
    this.logs[sheet].push(...rows.map((r) => r.slice()));
  }
  query(sheet: LogSheet, key: string): (string | number)[][] {
    return this.logs[sheet].filter((r) => String(r[0]) === key);
  }
  touch(code: string, playerId: string, now: number): void {
    this.seen.set(`${code}:${playerId}`, now);
  }
  presence(code: string, ids: string[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const id of ids) {
      const v = this.seen.get(`${code}:${id}`);
      if (v !== undefined) out[id] = v;
    }
    return out;
  }
}
