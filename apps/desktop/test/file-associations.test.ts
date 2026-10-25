import { readFileSync } from 'node:fs';
import { OPENABLE_EXTENSIONS } from '@photo/platform';
import { describe, expect, it } from 'vitest';

/*
 * Finder's "Open With" (electron-builder.yml) is a deliberate subset of the
 * one list of what the app opens (RT-164): every association opens, and
 * videos, sounds and fonts are left to their own apps.
 */

const builder = readFileSync(
  new URL('../electron-builder.yml', import.meta.url),
  'utf8',
);
const associated = [...builder.matchAll(/^\s+- ext: (.+)$/gm)].flatMap(
  ([, ext]) =>
    ext
      .replace(/[[\]]/g, '')
      .split(',')
      .map((each) => `.${each.trim()}`),
);

describe("Finder's Open With", () => {
  it('lists only what the app opens', () => {
    expect(associated.length).toBeGreaterThan(40);
    for (const ext of associated)
      expect([...OPENABLE_EXTENSIONS, '.toollyst']).toContain(ext);
  });

  it('leaves videos, sounds and fonts to their own apps', () => {
    for (const ext of ['.mp4', '.mov', '.mp3', '.wav', '.ttf', '.woff2'])
      expect(associated).not.toContain(ext);
  });
});
