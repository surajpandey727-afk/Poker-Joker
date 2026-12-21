/**
 * Google Apps Script entry point. Bundled by scripts/build-apps-script.ts into apps-script/Code.gs.
 * Storage: the Google Sheet the script is bound to (or SPREADSHEET_ID script property).
 *   - "Data" sheet: key/value JSON records (tables, profiles, loans).
 *   - "Ledger", "Events", "LoanEvents": append-only audit logs.
 * CacheService holds hot copies and player presence for fast polling.
 */
import { handle, type Env } from './api';
import { LOG_HEADERS, type LogSheet, type Store } from './store';

declare const SpreadsheetApp: any;
declare const LockService: any;
declare const CacheService: any;
declare const ContentService: any;
declare const Utilities: any;
declare const PropertiesService: any;
declare const HtmlService: any;
declare const ScriptApp: any;

const DATA = 'Data';
const CHUNK = 45000; // stay under the 50,000-character cell limit
const MAX_CHUNKS = 20;

function spreadsheet() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet(name: string, headers: string[]) {
  const ss = spreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

const dataHeaders = ['key', 'updated', 'chunks', ...Array.from({ length: MAX_CHUNKS }, (_, i) => `json_${i + 1}`)];

function findRow(sh: any, key: string): number {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('row:' + key);
  if (cached) {
    const r = Number(cached);
    if (r <= sh.getLastRow() && sh.getRange(r, 1).getValue() === key) return r;
  }
  const found = sh.getRange('A:A').createTextFinder(key).matchEntireCell(true).findNext();
  if (!found) return 0;
  const row = found.getRow();
  cache.put('row:' + key, String(row), 21600);
  return row;
}

function secureRandInt(n: number): number {
  if (!Number.isInteger(n) || n <= 0 || n > 0xffffffff) throw new Error('bad range');
  const limit = Math.floor(0x100000000 / n) * n;
  while (true) {
    // UUID v4 from Utilities.getUuid() is backed by Java SecureRandom; its first 32 bits are random.
    const x = parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16);
    if (x < limit) return x % n;
  }
}

class SheetStore implements Store {
  private cache = CacheService.getScriptCache();
  private memo = new Map<string, string>();

  withLock<T>(fn: () => T): T {
    const lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      const out = fn();
      SpreadsheetApp.flush();
      return out;
    } finally {
      lock.releaseLock();
    }
  }

  get<T>(key: string): T | null {
    if (this.memo.has(key)) return JSON.parse(this.memo.get(key)!) as T;
    const hot = this.cache.get('kv:' + key);
    if (hot) {
      this.memo.set(key, hot);
      return JSON.parse(hot) as T;
    }
    const sh = sheet(DATA, dataHeaders);
    const row = findRow(sh, key);
    if (!row) return null;
    const values = sh.getRange(row, 1, 1, 3 + MAX_CHUNKS).getValues()[0];
    const n = Number(values[2]) || 1;
    const json = values.slice(3, 3 + n).join('');
    if (!json) return null;
    this.memo.set(key, json);
    this.cacheJson(key, json);
    return JSON.parse(json) as T;
  }

  put(key: string, value: unknown): void {
    const json = JSON.stringify(value);
    const chunks: string[] = [];
    for (let i = 0; i < json.length; i += CHUNK) chunks.push(json.slice(i, i + CHUNK));
    if (chunks.length > MAX_CHUNKS) throw new Error('Record too large');
    const sh = sheet(DATA, dataHeaders);
    const row = findRow(sh, key) || sh.getLastRow() + 1;
    const rowValues = [key, new Date(), chunks.length, ...Array.from({ length: MAX_CHUNKS }, (_, i) => chunks[i] ?? '')];
    // Store as plain text so Sheets never reinterprets the JSON.
    sh.getRange(row, 1, 1, rowValues.length).setNumberFormat('@').setValues([rowValues]);
    this.cache.put('row:' + key, String(row), 21600);
    this.memo.set(key, json);
    this.cacheJson(key, json);
  }

  private cacheJson(key: string, json: string) {
    try {
      if (json.length < 95000) this.cache.put('kv:' + key, json, 21600);
      else this.cache.remove('kv:' + key);
    } catch (e) {
      this.cache.remove('kv:' + key);
    }
  }

  append(name: LogSheet, rows: (string | number)[][]): void {
    if (!rows.length) return;
    const sh = sheet(name, LOG_HEADERS[name]);
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
  }

  query(name: LogSheet, key: string): (string | number)[][] {
    const sh = sheet(name, LOG_HEADERS[name]);
    const cells = sh.getRange('A:A').createTextFinder(key).matchEntireCell(true).findAll();
    const width = LOG_HEADERS[name].length;
    return cells.map((c: any) => sh.getRange(c.getRow(), 1, 1, width).getValues()[0]);
  }

  touch(code: string, playerId: string, now: number): void {
    this.cache.put(`seen:${code}:${playerId}`, String(now), 21600);
  }

  presence(code: string, ids: string[]): Record<string, number> {
    const keys = ids.map((id) => `seen:${code}:${id}`);
    const got = keys.length ? this.cache.getAll(keys) : {};
    const out: Record<string, number> = {};
    ids.forEach((id, i) => {
      if (got[keys[i]]) out[id] = Number(got[keys[i]]);
    });
    return out;
  }
}

const env: Env = { now: () => Date.now(), randInt: secureRandInt };

function respond(body: unknown) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

/** Serves the full app (single HTML file) so the web app link itself is playable. */
function page(e: any) {
  let url = '';
  try {
    url = ScriptApp.getService().getUrl() || '';
  } catch (err) {
    url = '';
  }
  const join = String(e?.parameter?.join ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const html = HtmlService.createHtmlOutputFromFile('Index')
    .getContent()
    .replace('__PJ_EXEC_URL__', url.replace(/["<>\\]/g, ''))
    .replace('__PJ_JOIN__', join);
  return HtmlService.createHtmlOutput(html)
    .setTitle('Poker Joker')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Called from the Apps Script-hosted page through google.script.run. */
export function api(json: string): string {
  let req: any;
  try {
    req = JSON.parse(json);
  } catch (err) {
    return JSON.stringify({ ok: false, error: 'Bad request.' });
  }
  return JSON.stringify(handle(req, new SheetStore(), env));
}

export function doGet(e: any) {
  const q = e?.parameter?.q;
  if (e?.parameter?.health) return respond({ ok: true, service: 'Poker Joker API', version: 1 });
  if (!q) return page(e);
  let req: any;
  try {
    req = JSON.parse(q);
  } catch (err) {
    return respond({ ok: false, error: 'Bad request.' });
  }
  return respond(handle(req, new SheetStore(), env));
}

export function doPost(e: any) {
  let req: any;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return respond({ ok: false, error: 'Bad request.' });
  }
  return respond(handle(req, new SheetStore(), env));
}

/** Run once from the Apps Script editor to create the sheets and grant permissions. */
export function setup() {
  sheet(DATA, dataHeaders);
  for (const name of Object.keys(LOG_HEADERS) as LogSheet[]) sheet(name, LOG_HEADERS[name]);
  return 'Poker Joker sheets are ready.';
}
