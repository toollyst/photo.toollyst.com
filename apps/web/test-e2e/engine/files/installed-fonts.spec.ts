import { existsSync, readFileSync } from 'node:fs';

import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  blockFont,
  box,
  call,
  colorsAt,
  decode,
  exported,
  near,
  newCanvas,
  photoOf,
  refused,
  start,
} from '../agent';

/*
 * Fonts installed on the device, as Photoshop's font menu lists them: an
 * agent finds one by name and sets text in it. Only its name goes into the
 * photo; the letters draw from the device's file, and go into an SVG as
 * paths. The device's fonts are a stand-in here (Local Font Access answered
 * with one font, its capitals solid blocks). A device font (Serif) outlines
 * from the installed face it draws with, and only that one.
 */

/** Local Font Access answering with these files, by PostScript name. */
async function installed(page: Page, files: Record<string, Buffer>) {
  const fonts = Object.fromEntries(
    Object.entries(files).map(([name, bytes]) => [
      name,
      bytes.toString('base64'),
    ]),
  );
  await page.addInitScript((all) => {
    const faces = Object.entries(all).map(([name, data]) => ({
      postscriptName: name,
      fullName: name,
      family: name,
      style: 'Regular',
      blob: async () =>
        new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], {
          type: 'font/ttf',
        }),
    }));
    (
      window as unknown as {
        queryLocalFonts(options?: {
          postscriptNames?: string[];
        }): Promise<typeof faces>;
      }
    ).queryLocalFonts = async (options) =>
      faces.filter(
        (face) =>
          !options?.postscriptNames ||
          options.postscriptNames.includes(face.postscriptName),
      );
  }, fonts);
}

const TEXT = {
  text: 'II',
  color: '#000000',
  position: 'free',
  placement: box(0.1, 0.2, 0.8, 0.6),
};

/** A row through the letters, as 0–1 points. */
const ROW = Array.from({ length: 80 }, (_, i): [number, number] => [
  (i + 0.5) / 80,
  0.45,
]);

test('text in an installed font draws its letters, kept by its name only', async ({
  page,
}) => {
  const font = blockFont().toString('base64');
  await page.addInitScript((data) => {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    const installed = {
      postscriptName: 'BlockFace-Regular',
      fullName: 'Block Face',
      family: 'Block Face',
      style: 'Regular',
      blob: async () => new Blob([bytes], { type: 'font/ttf' }),
    };
    (
      window as unknown as {
        queryLocalFonts(options?: {
          postscriptNames?: string[];
        }): Promise<(typeof installed)[]>;
      }
    ).queryLocalFonts = async (options) =>
      !options?.postscriptNames ||
      options.postscriptNames.includes(installed.postscriptName)
        ? [installed]
        : [];
  }, font);
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');

  const { fonts } = (await call(page, 'installed_fonts', {
    query: 'block',
  })) as { fonts: { font: string }[] };
  expect(fonts).toEqual([
    {
      font: 'l:BlockFace-Regular',
      name: 'Block Face',
      family: 'Block Face',
      style: 'Regular',
    },
  ]);
  await addLayer(page, 'layer:text', { ...TEXT, font: fonts[0].font });
  // The file's solid blocks ink a good share of the row, where a device
  // font's two narrow I's would ink little; paper between them.
  const colors = await colorsAt(page, ROW);
  const inked = colors.filter((color) => near(color, [0, 0, 0], 40)).length;
  expect(inked / colors.length).toBeGreaterThan(0.2);
  expect(near(colors[40], [255, 255, 255], 40)).toBe(true);
  // Nothing of the font is kept with the photo.
  const { library } = (await photoOf(page)) as {
    library?: { fonts?: unknown[] };
  };
  expect(library?.fonts ?? []).toEqual([]);

  const svg = (await exported(page, { format: 'svg' })).bytes.toString();
  expect(svg).toContain('<path');
  expect(svg).not.toContain('<image');
});

test('a font the device doesn’t have draws a stand-in, quietly', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:text', { ...TEXT, font: 'l:Not-Here' });
  const colors = await colorsAt(page, ROW);
  // Some ink: a stand-in's letters.
  expect(colors.some((color) => near(color, [0, 0, 0], 60))).toBe(true);
});

const GEORGIA = '/System/Library/Fonts/Supplemental/Georgia.ttf';

test('Serif text outlines from the installed face it draws with', async ({
  page,
}) => {
  // The device's own Georgia, as a Mac has it; the browser draws Serif with it.
  test.skip(!existsSync(GEORGIA), 'This device has no Georgia');
  await installed(page, { Georgia: readFileSync(GEORGIA) });
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:text', {
    ...TEXT,
    text: 'Hag',
    font: 'serif',
    weight: 400,
  });
  const png = await exported(page);
  const svg = await exported(page, { format: 'svg' });
  const markup = svg.bytes.toString();
  expect(markup).toContain('<path');
  expect(markup).not.toContain('<image');
  // The letters' paths ink where the canvas inks.
  const [drawn, outlined] = await Promise.all(
    [png, svg].map(async (file) => (await decode(page, file, ROW)).pixels),
  );
  const differ = drawn.filter(
    (pixel, i) => Math.abs(pixel[0] - outlined[i][0]) > 96,
  ).length;
  expect(differ).toBeLessThan(4);
});

test('Serif text stays a picture when no installed face measures as drawn', async ({
  page,
}) => {
  // A face named as the stack's, but not the one the browser draws with.
  await installed(page, {
    Georgia: blockFont(),
    TimesNewRomanPSMT: blockFont(),
  });
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  const { stepId } = await addLayer(page, 'layer:text', {
    ...TEXT,
    font: 'serif',
    weight: 400,
  });
  const svg = (await exported(page, { format: 'svg' })).bytes.toString();
  expect(svg).toContain('<image');
  // Convert to shapes says why.
  expect(
    await refused(page, 'layer', {
      photoId: null,
      id: stepId as string,
      action: 'to_path',
      name: null,
      with: null,
    }),
  ).toContain('doesn’t share');
});

test('Serif text still exports, as a picture, when the device never tells its fonts', async ({
  page,
}) => {
  await page.addInitScript(() => {
    (
      window as unknown as { queryLocalFonts(): Promise<never> }
    ).queryLocalFonts = () => new Promise<never>(() => {});
  });
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:text', { ...TEXT, font: 'serif', weight: 400 });
  const svg = (await exported(page, { format: 'svg' })).bytes.toString();
  expect(svg).toContain('<image');
});
