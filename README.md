# POKER JOKER

**Your table. Your chips. Your game.**

Poker Joker replaces physical chips with a shared, live digital chip system for **No-Limit Texas Hold'em**. Friends sit at the same real table, each on their own phone (Android, iPhone, tablet or desktop), and every bet, pot and balance stays in sync on every device.

- Create a table, share a six-character code, up to 8 players join with just a nickname. No email, no password.
- A server-authoritative Hold'em engine: blinds, betting order, minimum raises, incomplete all-in raises, side pots, split pots, odd chips, uncalled bets, showdown and hand ranking.
- Two card modes: **App deals cards** (each phone shows its own private hole cards) or **Real cards** (deal a real deck; the app tracks chips and players confirm the winner).
- Immutable chip ledger with a reconciliation check on every action: chips in play always equal chips issued.
- No table boss: anyone can deal; ending the session and chip adjustments need a majority vote.
- Reconnect any time with your seat and chips intact; move to a new phone with your seat PIN.
- **Loans**: a separate tracker for money lent between players, with fixed simple interest, partial repayments, acknowledgements and an audit log. It never touches poker chips and never moves money.
- Installable PWA ("Add to Home Screen") with app icon, splash colours and offline app shell.

## How it works

```
 Phones (React PWA)  ──poll every 1.5 s / send actions──▶  Google Apps Script web app  ──▶  Google Sheet
   GitHub Pages                                             (same TypeScript engine,         Data · Ledger ·
   or the Apps Script page itself                           LockService, CacheService)       Events · LoanEvents
```

- **Frontend**: React + TypeScript + Vite + Tailwind CSS + Framer Motion + Lucide.
- **Backend**: a Google Apps Script web app bound to your Google Sheet. It runs exactly the same engine code as the tests (`src/engine`, `src/backend/api.ts`), bundled by esbuild into `apps-script/Code.gs`.
- **Storage**: the Sheet. `Data` holds one JSON record per table, profile and loan; `Ledger`, `Events` and `LoanEvents` are append-only audit logs you can read in Sheets.
- **Real-time**: each phone polls; when nothing changed the server answers with a tiny "same version" reply plus who is online. Actions return the new state immediately (server acknowledgement). Typical delay between phones is 1–3 seconds.
- **Integrity**: every write runs under a global lock; each action carries a unique id (duplicate taps are ignored) and the version the player was looking at (stale taps are rejected); the reconciliation check aborts any write that would create or destroy chips or allow a negative balance.
- **Privacy**: the deck and other players' hole cards never leave the server. Each device holds a random 32-character seat token; nobody can act for another seat.
- **Shuffling**: Fisher–Yates driven by `Utilities.getUuid()` (Java `SecureRandom`) with rejection sampling.

> Why not Supabase? You asked to keep the backend simple and use Google Sheets. The Sheets + Apps Script design needs no extra accounts or keys and costs nothing. It suits a home game (one table of 8 is ~5 requests/second). For many simultaneous tables, the same `Store` interface (`src/backend/store.ts`) can be pointed at Postgres/Supabase.

## Setup (about 5 minutes, once)

### 1. Install the backend in your Google Sheet

1. Open your Google Sheet. Choose **Extensions → Apps Script**.
2. Replace everything in `Code.gs` with the contents of [`apps-script/Code.gs`](apps-script/Code.gs).
3. Click **Project Settings** (gear) → tick **Show "appsscript.json" manifest file**. Back in the editor, open `appsscript.json` and replace it with [`apps-script/appsscript.json`](apps-script/appsscript.json).
4. Optional but recommended: click **＋ → HTML**, name it `Index` (exactly), and paste [`apps-script/Index.html`](apps-script/Index.html). This makes the web-app link itself a playable copy of Poker Joker.
5. Select the function **`setup`** in the toolbar and click **Run**. Approve the permission prompt (it only asks to edit this spreadsheet). This creates the tabs `Data`, `Ledger`, `Events`, `LoanEvents`. Your existing tabs are not touched.
6. Click **Deploy → New deployment → ⚙ Web app**. Set **Execute as: Me** and **Who has access: Anyone**. Click **Deploy** and copy the **Web app URL** (ends in `/exec`).

Updating later: paste the new files, then **Deploy → Manage deployments → ✏ → Version: New version → Deploy** (the URL stays the same).

### 2. Publish the app on GitHub Pages

1. In the repository go to **Settings → Secrets and variables → Actions → Variables** and add `API_URL` = your `/exec` URL.
2. **Settings → Pages → Source: GitHub Actions**. (Pages from a private repository needs a paid GitHub plan; on the free plan make the repository public.)
3. Push to `main` (or run the **Deploy to GitHub Pages** workflow). The site appears at `https://<your-username>.github.io/poker-joker/`.

Anyone can also point any copy of the app at a server by opening it once with `?api=<url>` or via **Settings → Game server**.

### Credentials

No secret keys are needed or stored anywhere in this repository. The Apps Script runs under your Google account; the only value the frontend needs is the public web-app URL. Never commit a Google service account key or any other secret.

## Development

```bash
npm install
npm run dev:server        # local API on http://localhost:8787 (in-memory, same handler as production)
VITE_API_URL=http://localhost:8787 npm run dev
npm test                  # engine, API, loans and Apps Script bundle tests
npm run build:gas         # regenerate apps-script/Code.gs and Index.html
```

End-to-end (three simulated phones in Chrome):

```bash
VITE_API_URL=http://localhost:8787 npx vite build
npm run dev:server & npx vite preview --port 4173 &
APP_URL=http://localhost:4173 npm run test:e2e
```

## Tests

| Area | Where |
| --- | --- |
| Hand evaluator: all 10 ranks, kickers, wheel, ties; cross-checked against an independent evaluator on 3,000 random match-ups | `tests/evaluator.test.ts` |
| Heads-up blinds and order, 8-player game, dealer rotation, check/call/bet/raise, minimum and invalid raises, fold, all-in, short all-in not re-opening betting, uncalled bets, side pots, split pots and odd chips, 300 random hands with reconciliation, away players, real-cards showdown | `tests/engine.test.ts` |
| Joining, PINs, 8-seat limit, reconnection, moving phones, token security, hidden cards, adjustments by vote, duplicate and simultaneous actions, several devices seeing identical state, disconnect grace period, pause, leave, end-session vote, ledger reconciliation, loans | `tests/api.test.ts` |
| Simple interest, rounding, no time-based interest, partial/multiple/full repayment | `tests/loans.test.ts` |
| Generated `Code.gs` running against a simulated Sheets/Cache/Lock runtime | `tests/apps-script.test.ts` |
| Browser journeys with three phones: create, share, join, deal, raise, call, showdown, reconnect, fold, pause/resume, summary, loans | `e2e/run.ts` |

## Project layout

```
src/engine/        Pure game logic: cards, evaluator, Hold'em state machine, public view, loans
src/backend/       Request handler (api.ts), storage interface, Apps Script adapter
src/screens/       Home, create/join, table, summary, loans, settings
src/components/    Design-system pieces (sheets, cards, toasts, badges)
apps-script/       Generated files to paste into Apps Script
server/            Local development API
tests/, e2e/       Automated tests
```

## Rules notes

- Heads-up: the dealer posts the small blind and acts first pre-flop, last afterwards.
- A short big blind (all-in for less) still requires others to call the full big blind; any excess is returned as an uncalled bet.
- An all-in that is less than a full raise does not re-open betting to players who have already acted (TDA rule).
- Odd chips in a split pot go to the winner(s) closest to the dealer's left.
- Players disconnected longer than the grace period (5 minutes) are skipped when dealing; if one is due to act, another player can check/fold for them. Their chips are never taken.

## Limitations (honest list)

- Sync is by polling, so expect 1–3 seconds between phones on Google's servers.
- Apps Script has daily quotas suitable for home games, not a commercial card room.
- This is a web app installed from the browser. There is no App Store or Google Play build.
