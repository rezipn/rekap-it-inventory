import { defineConfig } from 'vite';
import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

function copyPdfAssets() {
  return {
    name: 'copy-pdf-assets',
    closeBundle() {
      for (const dir of ['standard_fonts', 'cmaps']) {
        const from = resolve('node_modules/pdfjs-dist', dir);
        const to = resolve('dist', dir);
        if (existsSync(from)) cpSync(from, to, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [copyPdfAssets()],
  build: { chunkSizeWarningLimit: 1600 },
});
