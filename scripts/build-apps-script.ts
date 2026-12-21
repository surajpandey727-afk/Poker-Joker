/** Bundles the shared engine + API into a single Apps Script file: apps-script/Code.gs */
import { build } from 'esbuild';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const out = await build({
  entryPoints: ['src/backend/gas-entry.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'PokerJoker',
  target: 'es2019',
  write: false,
  charset: 'utf8',
  legalComments: 'none',
});
const banner = `/**
 * POKER JOKER — Google Apps Script backend (generated file, do not edit by hand).
 * Source: src/backend and src/engine in the poker-joker repository.
 * Build: npm run build:gas
 */
`;
const glue = `
function doGet(e) { return PokerJoker.doGet(e); }
function doPost(e) { return PokerJoker.doPost(e); }
function setup() { return PokerJoker.setup(); }
function api(json) { return PokerJoker.api(json); }
`;
mkdirSync('apps-script', { recursive: true });
writeFileSync('apps-script/Code.gs', banner + out.outputFiles[0].text + glue);
writeFileSync(
  'apps-script/appsscript.json',
  JSON.stringify(
    {
      timeZone: 'Europe/London',
      runtimeVersion: 'V8',
      exceptionLogging: 'STACKDRIVER',
      oauthScopes: ['https://www.googleapis.com/auth/spreadsheets'],
      webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' },
    },
    null,
    2,
  ) + '\n',
);
// The playable page served by the web app (single self-contained HTML file).
if (!process.argv.includes('--no-html')) {
  execSync('npx vite build --mode gas', { stdio: 'inherit' });
  let html = readFileSync('dist-gas/index.html', 'utf8');
  // Move the inline app bundle to the end of <body> as a classic script (most compatible with HtmlService).
  const m = html.match(/<script type="module" crossorigin>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('bundle script not found');
  html = html.replace(m[0], '');
  html = html.replace('</body>', () => `<script>${m[1]}</script>\n</body>`);
  // Files only the GitHub Pages build has.
  html = html.replace(/<link rel="(manifest|apple-touch-icon|icon)"[^>]*>\s*/g, '');
  writeFileSync('apps-script/Index.html', html);
  console.log('Wrote apps-script/Index.html');
} else if (!existsSync('apps-script/Index.html')) {
  console.log('Skipped Index.html');
}
console.log('Wrote apps-script/Code.gs (' + out.outputFiles[0].text.length + ' bytes)');
