import { describe, expect, it } from 'vitest';

import type { LocalFonts } from '../src';

/**
 * Installed fonts: every one listed has its names and a file to read by
 * its PostScript name; a font the device doesn't have reads as nothing.
 * `make` gives fonts with at least one installed.
 */
export function localFontsContract(name: string, make: () => LocalFonts) {
  describe(`${name}: LocalFonts`, () => {
    it('lists fonts with their names', async () => {
      const fonts = await make().list();
      expect(fonts.length).toBeGreaterThan(0);
      for (const font of fonts) {
        expect(font.name).toBeTruthy();
        expect(font.fullName).toBeTruthy();
        expect(typeof font.family).toBe('string');
        expect(typeof font.style).toBe('string');
      }
      expect(new Set(fonts.map((font) => font.name)).size).toBe(fonts.length);
    });

    it('reads a listed font’s file by its name, nothing for one not there', async () => {
      const fonts = make();
      const [first] = await fonts.list();
      const file = await fonts.read(first.name);
      expect(file?.size).toBeGreaterThan(0);
      expect(await fonts.read('No-Such-Font-Anywhere')).toBeNull();
    });
  });
}
