/**
 * Runs the generated apps-script/Code.gs inside a simulated Apps Script runtime
 * (fake SpreadsheetApp, CacheService, LockService…) to check the Sheets storage adapter end to end.
 */
import { describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';

function fakeRuntime() {
  const sheets = new Map<string, any[][]>();
  const cache = new Map<string, string>();
  const mkSheet = (name: string) => {
    const rows = sheets.get(name)!;
    const range = (r: number, c: number, nr = 1, nc = 1) => ({
      setValues(v: any[][]) {
        for (let i = 0; i < nr; i++) {
          rows[r - 1 + i] ??= [];
          for (let j = 0; j < nc; j++) rows[r - 1 + i][c - 1 + j] = v[i][j] instanceof Date ? v[i][j].toISOString() : v[i][j];
        }
        return this;
      },
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? '')),
      getValue: () => rows[r - 1]?.[c - 1] ?? '',
      setFontWeight() { return this; },
      setNumberFormat() { return this; },
    });
    return {
      getRange: (a: any, b?: number, c?: number, d?: number) => {
        if (a === 'A:A')
          return {
            createTextFinder: (key: string) => {
              const hits = rows.map((r, i) => (r && String(r[0]) === key ? i + 1 : 0)).filter(Boolean);
              const f = { matchEntireCell: () => f, findNext: () => (hits[0] ? { getRow: () => hits[0] } : null), findAll: () => hits.map((h) => ({ getRow: () => h })) };
              return f;
            },
          };
        return range(a, b!, c, d);
      },
      getLastRow: () => rows.length,
      setFrozenRows() {},
    };
  };
  const ss = {
    getSheetByName: (n: string) => (sheets.has(n) ? mkSheet(n) : null),
    insertSheet: (n: string) => (sheets.set(n, []), mkSheet(n)),
  };
  const g: any = {
    console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cache.get(k) ?? null,
        put: (k: string, v: string) => void cache.set(k, v),
        remove: (k: string) => void cache.delete(k),
        getAll: (ks: string[]) => Object.fromEntries(ks.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])),
      }),
    },
    Utilities: { getUuid: () => randomUUID() },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => ({ body: s }) }) },
  };
  return { g, sheets, cache };
}

describe('Apps Script bundle', () => {
  it('serves the API from Google Sheets storage', () => {
    execSync('npx tsx scripts/build-apps-script.ts --no-html', { stdio: 'ignore' });
    const { g, sheets, cache } = fakeRuntime();
    vm.createContext(g);
    vm.runInContext(readFileSync('apps-script/Code.gs', 'utf8'), g);
    expect(g.setup()).toMatch(/ready/);
    const post = (req: any) => JSON.parse(g.doPost({ postData: { contents: JSON.stringify(req) } }).body);
    const get = (req: any) => JSON.parse(g.doGet({ parameter: { q: JSON.stringify(req) } }).body);
    const dev = (n: number) => ({ profileId: `device-${n}-abcdef`, secret: `secret-for-device-${n}-xyz` });

    const t = post({ action: 'createTable', ...dev(0), name: 'Ann', config: { name: 'Club' } });
    expect(t.ok).toBe(true);
    const j = post({ action: 'joinTable', ...dev(1), code: t.code, name: 'Ben' });
    expect(j.ok).toBe(true);
    expect(post({ action: 'start', code: t.code, token: t.token }).ok).toBe(true);

    // Cold read straight from the sheet (cache cleared) must match.
    const hot = get({ action: 'state', code: t.code, token: t.token });
    cache.clear();
    const cold = get({ action: 'state', code: t.code, token: t.token });
    expect(cold.state.version).toBe(hot.state.version);
    expect(cold.state.hand.myCards).toEqual(hot.state.hand.myCards);

    const actor = cold.state.hand.toAct === t.playerId ? t : j;
    expect(post({ action: 'act', code: t.code, token: actor.token, move: { type: 'fold' } }).ok).toBe(true);
    expect(sheets.get('Ledger')!.length).toBeGreaterThan(4);
    expect(sheets.get('Events')!.length).toBeGreaterThan(3);
    expect(sheets.get('Data')!.some((r) => r[0] === `table:${t.code}`)).toBe(true);
    const ledger = get({ action: 'ledger', code: t.code, token: t.token });
    expect(ledger.rows.length).toBeGreaterThan(3);
    expect(get({ action: 'nope' }).ok).toBe(false);
  });
});
