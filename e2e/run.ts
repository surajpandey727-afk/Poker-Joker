/**
 * End-to-end journeys with several real browser "phones" on one table.
 * Needs: the local API (npm run dev:server) and the built app served (npx vite preview --port 4173),
 * built with VITE_API_URL=http://localhost:8787. Set CHROME_PATH if Chrome is not at /usr/bin/google-chrome.
 * Usage: APP_URL=http://localhost:4173 npm run test:e2e
 */
import { chromium, type Browser, type Page } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const APP = process.env.APP_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? 'e2e/screenshots';
mkdirSync(SHOTS, { recursive: true });

let failures = 0;
function check(cond: unknown, msg: string) {
  if (cond) console.log('  ✓ ' + msg);
  else {
    failures++;
    console.log('  ✗ ' + msg);
  }
}

async function phone(browser: Browser, w = 390, h = 844): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => {
    failures++;
    console.log('  ✗ page error: ' + e.message);
  });
  return page;
}

async function shot(p: Page, name: string) {
  await p.screenshot({ path: `${SHOTS}/${name}.png` });
}

const pot = async (p: Page) => (await p.locator('text=Pot').first().locator('xpath=..').innerText()).replace(/\s+/g, ' ');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  try {
    console.log('Journey 1: create a table and share it');
    const a = await phone(browser);
    await a.goto(APP + '/#/');
    await a.getByText('Your table. Your chips. Your game.').waitFor();
    await shot(a, '01-home');
    await a.getByRole('button', { name: /CREATE A TABLE/ }).click();
    await a.getByPlaceholder('e.g. Suraj').fill('Alice');
    await shot(a, '02-create');
    await a.getByRole('button', { name: 'CREATE TABLE' }).click();
    await a.getByText('SHARE TABLE').first().waitFor();
    const code = (await a.locator('.font-mono.text-5xl').first().innerText()).trim();
    check(/^[A-Z2-9]{6}$/.test(code), `table code ${code} shown`);
    await shot(a, '03-share');
    await a.getByRole('button', { name: 'Close' }).click();

    console.log('Journey 2: two more phones join with the code');
    const others: Page[] = [];
    for (const [i, n] of ['Bob', 'Cara'].entries()) {
      const p = await phone(browser, i ? 412 : 360, i ? 915 : 780);
      await p.goto(APP + '/#/join');
      await p.getByPlaceholder('ABC123').fill(code);
      await p.getByText(/seats free/).waitFor();
      if (i === 0) await shot(p, '04-join');
      await p.getByPlaceholder('e.g. Priya').fill(n);
      await p.getByRole('button', { name: 'JOIN TABLE' }).click();
      await p.getByText('Players (').waitFor();
      others.push(p);
    }
    const [b, c] = others;
    await a.getByText('Cara').first().waitFor({ timeout: 5000 });
    check(true, 'creator sees new players live');
    await shot(a, '05-lobby');

    console.log('Journey 3: anyone starts; play a full hand by tapping buttons');
    await b.getByRole('button', { name: /START GAME/ }).click();
    const phones = [a, b, c];
    await a.getByText(/PRE-FLOP/).waitFor({ timeout: 5000 });
    for (const p of phones) await p.getByText(/PRE-FLOP/).waitFor({ timeout: 5000 });
    check(true, 'all three phones show the dealt hand');
    let raised = false;
    for (let step = 0; step < 30; step++) {
      await Promise.all(phones.map((p) => p.waitForTimeout(250)));
      const actor = (await Promise.all(phones.map(async (p) => ((await p.getByText('Your turn').count()) > 0 ? p : null)))).find(Boolean);
      const over = await a.getByText(/HAND OVER/).count();
      if (over) break;
      if (!actor) {
        await a.waitForTimeout(600);
        continue;
      }
      if (step === 0) await shot(actor, '06-your-turn');
      if (!raised && (await actor.getByRole('button', { name: /^RAISE$|^BET$/ }).isEnabled())) {
        await actor.getByRole('button', { name: /^RAISE$|^BET$/ }).click();
        await actor.getByLabel('Amount', { exact: true }).waitFor();
        await actor.getByLabel('Amount', { exact: true }).fill('80');
        await actor.getByLabel('Amount', { exact: true }).blur();
        await actor.waitForTimeout(600);
        await shot(actor, '07-bet-panel');
        await actor.getByRole('button', { name: /RAISE TO 80|BET 80/ }).click();
        raised = true;
        // Every phone sees the raise and the same pot.
        await a.waitForTimeout(2500);
        const pots = await Promise.all(phones.map(pot));
        check(new Set(pots).size === 1, `all phones agree on the pot after the raise (${pots[0]})`);
        continue;
      }
      const btn = actor.getByRole('button', { name: /^CHECK$|^CALL / });
      await btn.first().click();
      await actor.waitForTimeout(400);
    }
    for (const p of phones) await p.getByText(/HAND OVER/).waitFor({ timeout: 8000 });
    check(true, 'hand finished on every phone');
    await a.waitForTimeout(1600);
    await shot(a, '08-result');
    const totals = await Promise.all(
      phones.map(async (p) => {
        const nums = await p.locator('button .num.text-gold, button .text-gold.num').allInnerTexts();
        return nums.map((n) => Number(n.replace(/[^\d]/g, ''))).filter((n) => n > 0);
      }),
    );
    const sum = totals[0].slice(0, 3).reduce((s, n) => s + n, 0);
    check(sum === 3000, `chip total on the table is still 3,000 (${totals[0].slice(0, 3).join(' + ')})`);

    console.log('Journey 4: reconnect after closing the app');
    const bUrl = b.url();
    const bCtx = b.context();
    await b.close();
    await a.waitForTimeout(500);
    const b2 = await bCtx.newPage();
    await b2.goto(bUrl);
    await b2.getByText('HAND OVER').waitFor({ timeout: 6000 });
    check((await b2.getByText('Bob (you)').count()) > 0, 'Bob is back in the same seat with his chips');

    console.log('Journey 5: deal the next hand, fold, menu, pause');
    await c.getByRole('button', { name: 'DEAL NEXT HAND' }).click();
    await a.getByText(/PRE-FLOP/).waitFor({ timeout: 6000 });
    const all = [a, b2, c];
    await a.waitForTimeout(1500);
    const actor = (await Promise.all(all.map(async (p) => ((await p.getByText('Your turn').count()) > 0 ? p : null)))).find(Boolean)!;
    await actor.getByRole('button', { name: 'FOLD' }).click();
    await actor.waitForTimeout(1500);
    check((await actor.getByText('you folded').count()) > 0 || (await actor.getByText('HAND OVER').count()) > 0, 'fold registered');
    await a.getByRole('button', { name: 'Menu' }).click();
    await shot(a, '09-menu');
    await a.getByText('Pause game').click();
    await c.getByText(/Game paused by/).waitFor({ timeout: 5000 });
    check(true, 'pause shows on other phones');
    await c.getByRole('button', { name: /Resume/ }).first().click();
    await a.waitForTimeout(2000);
    check((await a.getByText(/Game paused by/).count()) === 0, 'resume clears the pause everywhere');
    await shot(c, '10-table-412');

    console.log('Journey 6: summary and loans');
    await a.goto(APP + `/#/summary/${code}`);
    await a.getByText('Hands played').waitFor();
    await shot(a, '11-summary');
    await a.goto(APP + '/#/loans');
    await a.getByRole('button', { name: /RECORD A NEW LOAN/ }).click();
    await a.getByRole('button', { name: /^Bob/ }).click();
    await a.getByPlaceholder('500').fill('500');
    await a.getByText('£550.00').waitFor();
    check(true, 'loan preview shows £50 interest and £550 total');
    await shot(a, '12-new-loan');
    await a.getByRole('button', { name: 'Save loan' }).click();
    await a.getByText('Left to pay').first().waitFor();
    await b2.goto(APP + '/#/loans');
    await b2.getByText(/You borrowed from Alice/).click();
    await b2.getByRole('button', { name: /acknowledge loan/ }).click();
    await b2.getByPlaceholder('Amount').fill('200');
    await b2.getByRole('button', { name: 'Save repayment' }).click();
    await b2.getByText('Waiting for lender').first().waitFor();
    await a.reload();
    await a.getByRole('button', { name: 'Confirm received' }).click();
    await a.getByText('£350.00').first().waitFor();
    check(true, 'partial repayment of £200 leaves £350');
    await shot(a, '13-loan-detail');

    console.log('Journey 7: desktop layout');
    const d = await phone(browser, 1280, 860);
    await d.goto(APP + `/#/t/${code}`);
    await d.getByText(/You are watching/).waitFor();
    await d.waitForTimeout(800);
    await shot(d, '14-desktop-spectator');
  } finally {
    await browser.close();
  }
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll end-to-end checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
