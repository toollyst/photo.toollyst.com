import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../fixtures';
import { decode, newCanvas, type Point, start } from './agent';

/*
 * Lightroom's Print to a file: open photos laid out on pages by the
 * engine, read back as the pages' pixels (JPEG) or the PDF's pages.
 */

type Printed = {
  name: string;
  mimeType: string;
  base64: string;
  pages: number;
};

async function print(
  page: Page,
  photoIds: string[],
  settings: Record<string, unknown>,
  template: string | null = null,
): Promise<Printed> {
  const result = await callTool(
    page,
    'print_photos',
    { photoIds, template, settings, save: null },
    'ask',
  );
  if (result.isError) throw new Error(`print_photos failed: ${result.text}`);
  const [file] = result.content as unknown as {
    resource?: { blob: string };
  }[];
  const about = JSON.parse(result.text) as Omit<Printed, 'base64'>;
  return { ...about, base64: file.resource?.blob ?? '' };
}

/** A 4 × 2 inch page at 100 ppi (400 × 200 px), no margins, two cells side by side. */
const TWO_UP = {
  page: { width: 4, height: 2, unit: 'in' },
  ppi: 100,
  margins: { top: 0, right: 0, bottom: 0, left: 0 },
  columns: 2,
  rows: 1,
  spacing: { x: 0, y: 0 },
  format: 'jpeg',
};

const red = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;
const blue = ([r, g, b]: number[]) => r < 60 && g < 60 && b > 200;
const white = ([r, g, b]: number[]) => r > 230 && g > 230 && b > 230;
const dark = ([r]: number[]) => r < 128;

async function photos(page: Page) {
  await start(page);
  const wide = await newCanvas(page, 600, 400, '#ff0000', 'Wide');
  const tall = await newCanvas(page, 400, 600, '#0000ff', 'Tall');
  return { wide, tall };
}

test('lays photos out in a grid, filling or fitting their cells', async ({
  page,
}) => {
  const { wide, tall } = await photos(page);
  let printed = await print(page, [wide, tall], { ...TWO_UP, fit: 'fill' });
  expect(printed).toMatchObject({ pages: 1, mimeType: 'image/jpeg' });
  const points: Point[] = [
    [0.25, 0.5],
    [0.75, 0.5],
    [0.25, 0.05],
    [0.03, 0.5],
  ];
  let picture = await decode(page, printed, points);
  expect([picture.width, picture.height]).toEqual([400, 200]);
  let [left, right, top] = picture.pixels;
  expect(red(left)).toBe(true);
  expect(blue(right)).toBe(true);
  expect(red(top)).toBe(true);
  // Fitting whole, the wide photo leaves paper above it in its square cell.
  printed = await print(page, [wide, tall], { ...TWO_UP, fit: 'fit' });
  picture = await decode(page, printed, points);
  [left, right, top] = picture.pixels;
  expect(red(left)).toBe(true);
  expect(white(top)).toBe(true);
  // On a tall page, turned to fit, it stands up and reaches higher.
  const tallPage = {
    ...TWO_UP,
    page: { width: 2, height: 4, unit: 'in' },
    columns: 1,
    fit: 'fit',
  };
  const high: Point[] = [[0.5, 0.2]];
  printed = await print(page, [wide], tallPage);
  expect(white((await decode(page, printed, high)).pixels[0])).toBe(true);
  printed = await print(page, [wide], { ...tallPage, rotate: true });
  expect(red((await decode(page, printed, high)).pixels[0])).toBe(true);
});

test('draws a border and captions, and repeats a photo in a package', async ({
  page,
}) => {
  const { wide, tall } = await photos(page);
  // A 10 pt border: about 14 px at 100 ppi.
  let printed = await print(page, [wide, tall], {
    ...TWO_UP,
    fit: 'fill',
    border: { width: 10, color: '#000000' },
  });
  let picture = await decode(page, printed, [
    [5 / 400, 0.5],
    [0.25, 0.5],
  ]);
  expect(dark(picture.pixels[0])).toBe(true);
  expect(red(picture.pixels[1])).toBe(true);
  // A caption under each photo: dark letters in the band at the bottom.
  printed = await print(page, [wide, tall], {
    ...TWO_UP,
    fit: 'fit',
    caption: { text: '{name}', size: 20, color: '#000000' },
  });
  picture = await decode(
    page,
    printed,
    Array.from({ length: 60 }, (_, i): Point => [0.05 + i * 0.006, 0.9]),
  );
  expect(picture.pixels.some(dark)).toBe(true);
  // A picture package: every cell the same photo, a page a photo.
  printed = await print(
    page,
    [wide, tall],
    {
      ...TWO_UP,
      layout: 'cells',
      cells: [
        { x: 0, y: 0, width: 2, height: 2 },
        { x: 2.5, y: 0.5, width: 1, height: 1 },
      ],
      guides: 'none',
    },
    'Picture package',
  );
  expect(printed).toMatchObject({ pages: 2, mimeType: 'application/zip' });
});

test('prints every page into one PDF the paper’s size', async ({ page }) => {
  const { wide, tall } = await photos(page);
  const printed = await print(page, [wide, tall, wide], {
    ...TWO_UP,
    format: 'pdf',
  });
  expect(printed).toMatchObject({ pages: 2, mimeType: 'application/pdf' });
  const text = Buffer.from(printed.base64, 'base64').toString('latin1');
  expect(text.startsWith('%PDF')).toBe(true);
  expect(text).toContain('/Count 2');
  // 4 × 2 inches in points.
  expect(text).toContain('/MediaBox [0 0 288 144]');
});
