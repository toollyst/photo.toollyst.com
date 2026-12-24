import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';

const FOLDER = path.dirname(require.resolve('@jsquash/avif/package.json'));

/**
 * jSquash's AVIF encoder and decoder served from node_modules, the very
 * files the CDN has (the encoder's WebAssembly is checked by its SHA-256).
 * `encoder: false`: it can't be downloaded. `hold`: each encoding first
 * holds its thread this many ms, as a large picture's does. Returns how
 * often the encoder was asked for, to change it while the page is open.
 */
export async function serveAvif(
  page: Page,
  { encoder = true, hold = 0 }: { encoder?: boolean; hold?: number } = {},
) {
  const state = { encoder, hold, asked: 0 };
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/@jsquash/avif@*/**', (route) => {
      const file = new URL(route.request().url()).pathname.replace(
        /^\/npm\/@jsquash\/avif@[^/]+\//,
        '',
      );
      if (file.startsWith('codec/enc/')) {
        state.asked++;
        if (!state.encoder) return route.abort();
      }
      const wasm = file.endsWith('.wasm');
      let body: Buffer | string = readFileSync(path.join(FOLDER, file));
      if (state.hold && file.endsWith('avif_enc.js')) {
        body = `${body.toString().replace('export default Module', 'const Real = Module')}
export default async (options) => {
  const real = await Real(options);
  return {
    encode(...args) {
      const until = Date.now() + ${state.hold};
      while (Date.now() < until) {}
      return real.encode(...args);
    },
  };
};`;
      }
      return route.fulfill({
        contentType: wasm ? 'application/wasm' : 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body,
      });
    });
  return state;
}
