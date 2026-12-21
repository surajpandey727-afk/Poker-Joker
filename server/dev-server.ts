/**
 * Local API server for development and end-to-end tests. Same request handler as production,
 * backed by an in-memory store. Run: npm run dev:server  (listens on http://localhost:8787)
 */
import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { handle } from '../src/backend/api';
import { MemoryStore } from '../src/backend/store';

const store = new MemoryStore();
const env = { now: () => Date.now(), randInt: (n: number) => randomInt(n) };
const port = Number(process.env.PORT ?? 8787);
const latency = Number(process.env.LATENCY_MS ?? 0);

createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') return res.end();
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    let out: unknown;
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      const q = req.method === 'GET' ? url.searchParams.get('q') : body;
      out = q ? handle(JSON.parse(q), store, env) : { ok: true, service: 'Poker Joker API (local)' };
    } catch {
      out = { ok: false, error: 'Bad request.' };
    }
    setTimeout(() => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(out));
    }, latency);
  });
}).listen(port, () => console.log(`Poker Joker local API on http://localhost:${port}`));
