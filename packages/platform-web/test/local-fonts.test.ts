import { localFontsContract } from '@photo/platform/contract';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { createWebLocalFonts } from '../src';

/*
 * Local Font Access as Chromium (Electron 44's) answers it on
 * macOS 27: the whole list, but never a query for some names asked
 * before any other. Text in a device font (Serif) reads its face by name
 * first, so it must come from the list.
 */

const FONTS = ['Georgia', 'Georgia-Bold', 'Helvetica'].map(
  (postscriptName) => ({
    postscriptName,
    fullName: postscriptName.replace('-', ' '),
    family: postscriptName.split('-')[0],
    style: postscriptName.includes('-') ? 'Bold' : 'Regular',
    blob: async () => new Blob([postscriptName]),
  }),
);

let asked: unknown[] = [];

beforeEach(() => {
  asked = [];
  (globalThis as { queryLocalFonts?: unknown }).queryLocalFonts = (options?: {
    postscriptNames?: string[];
  }) => {
    asked.push(options);
    return options?.postscriptNames
      ? new Promise(() => {})
      : Promise.resolve(FONTS);
  };
});

afterEach(() => {
  delete (globalThis as { queryLocalFonts?: unknown }).queryLocalFonts;
});

localFontsContract('web', createWebLocalFonts);

it('reads a font by its name before any list, from the whole list', async () => {
  const fonts = createWebLocalFonts();
  expect(await (await fonts.read('Georgia'))?.text()).toBe('Georgia');
  expect(await (await fonts.read('Georgia-Bold'))?.text()).toBe('Georgia-Bold');
  // One list for both.
  expect(asked).toEqual([undefined]);
});
