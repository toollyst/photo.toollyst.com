import { expect, test } from '../fixtures';
import {
  addLayer,
  blockFont,
  box,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  photoOf,
  start,
} from './agent';

/*
 * Fonts installed on the device, as Photoshop's font menu lists them: an
 * agent finds one by name and sets text in it. Only its name goes into the
 * photo; the letters draw from the device's file, and go into an SVG as
 * paths. The device's fonts are a stand-in here (Local Font Access answered
 * with one font, its capitals solid blocks).
 */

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
