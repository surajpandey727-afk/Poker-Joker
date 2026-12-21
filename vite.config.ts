import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Two builds:
//  - default: the installable PWA for static hosting (GitHub Pages). BASE_PATH is set by the Pages workflow.
//  - --mode gas: one self-contained HTML file served by the Google Apps Script web app itself.
export default defineConfig(({ mode }) => ({
  base: mode === 'gas' ? './' : process.env.BASE_PATH ?? '/',
  plugins: [react(), tailwindcss(), ...(mode === 'gas' ? [viteSingleFile()] : [])],
  build: mode === 'gas' ? { outDir: 'dist-gas', assetsInlineLimit: 100_000_000 } : { outDir: 'dist' },
  define: { __GAS__: JSON.stringify(mode === 'gas') },
  test: { include: ['tests/**/*.test.ts'] },
}) as any);
