import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const pdfjs = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));

/** Serves the character maps, fonts and decoders that some PDFs need. */
function pdfAssets(): Plugin {
  const folders = ['cmaps', 'standard_fonts', 'wasm'];
  // Quickjs runs scripts inside PDFs, which Sorty never does.
  const list = (folder: string) =>
    readdirSync(join(pdfjs, folder)).filter((name) => !/quickjs/i.test(name));
  return {
    name: 'pdf-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (request, response, next) => {
        const [folder = '', name = ''] = (request.url ?? '').slice(1).split('/');
        if (!folders.includes(folder) || !list(folder).includes(name)) {
          next();
          return;
        }
        if (name.endsWith('.js')) response.setHeader('Content-Type', 'text/javascript');
        response.end(readFileSync(join(pdfjs, folder, name)));
      });
    },
    generateBundle() {
      for (const folder of folders) {
        for (const name of list(folder)) {
          const source = readFileSync(join(pdfjs, folder, name));
          this.emitFile({ type: 'asset', fileName: `pdfjs/${folder}/${name}`, source });
        }
      }
    },
  };
}

/** Leaves pictures of the app icons that can't be chosen out of the light version. */
function oneIcon(): Plugin {
  return {
    name: 'one-icon',
    enforce: 'pre',
    transform: (code, id) =>
      id.endsWith('/src/themes/icons.ts')
        ? code.replace('/src/assets/icons/*.svg', '/src/assets/icons/sorty.svg')
        : undefined,
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), mode === 'light' ? oneIcon() : pdfAssets()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  clearScreen: false,
  server: {
    host: 'localhost',
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/crates/**', '**/target/**'] },
  },
  build: {
    // The system's own web view: Edge on Windows, Safari's engine elsewhere.
    target: ['darwin', 'linux'].includes(process.env.TAURI_ENV_PLATFORM ?? '')
      ? 'safari17'
      : 'chrome120',
    modulePreload: { polyfill: false },
    outDir: mode === 'light' ? 'dist-light' : 'dist',
  },
  test: {
    environment: 'jsdom',
    setupFiles: 'src/test-setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
  },
}));
