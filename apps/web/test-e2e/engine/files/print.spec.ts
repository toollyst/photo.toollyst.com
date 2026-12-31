import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../../fixtures';
import { decode, density, newCanvas, type Point, start, unzip } from '../agent';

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
/** White letters on red: thin ones never reach full white, but only they have green and blue. */
const lettered = ([r, g, b]: number[]) => r > 200 && g > 150 && b > 150;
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

test('brightens the photos alone for the print', async ({ page }) => {
  await start(page);
  const gray = await newCanvas(page, 400, 400, '#606060', 'Gray');
  // Fitted in a wide cell: paper either side of it.
  const points: Point[] = [
    [0.5, 0.5],
    [0.05, 0.5],
  ];
  const plain = await decode(
    page,
    await print(page, [gray], { ...TWO_UP, columns: 1, fit: 'fit' }),
    points,
  );
  const lighter = await decode(
    page,
    await print(page, [gray], {
      ...TWO_UP,
      columns: 1,
      fit: 'fit',
      adjust: { brightness: 50 },
    }),
    points,
  );
  const [before] = plain.pixels;
  const [after, paper] = lighter.pixels;
  expect(after[0] - before[0], `${before} → ${after}`).toBeGreaterThan(20);
  expect(white(paper)).toBe(true);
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
  // A caption right under each photo (the wide one ends at 0.73 of the page).
  printed = await print(page, [wide, tall], {
    ...TWO_UP,
    fit: 'fit',
    caption: { text: '{name}', size: 20, color: '#000000' },
  });
  picture = await decode(
    page,
    printed,
    Array.from({ length: 60 }, (_, i): Point => [0.05 + i * 0.006, 0.82]),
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

test('makes a book: a cover with its title over the first photo, then layouts in turn', async ({
  page,
}) => {
  const { wide, tall } = await photos(page);
  const book = async (ids: string[], settings: Record<string, unknown>) => {
    const result = await callTool(
      page,
      'book_photos',
      { photoIds: ids, settings, save: null },
      'ask',
    );
    if (result.isError) throw new Error(`book_photos failed: ${result.text}`);
    const [file] = result.content as unknown as {
      resource?: { blob: string };
    }[];
    return {
      ...(JSON.parse(result.text) as Omit<Printed, 'base64'>),
      base64: file.resource?.blob ?? '',
    };
  };
  // A 2 × 2 inch book at 100 ppi, no margins.
  const small = {
    size: { width: 2, height: 2, unit: 'in' },
    ppi: 100,
    margin: 0,
    pageNumbers: false,
  };
  // The cover, then the other two across one page.
  const pdf = await book([wide, tall, wide], {
    ...small,
    cover: { title: 'Trip', color: '#ffffff' },
    layouts: ['two-across'],
  });
  expect(pdf).toMatchObject({ pages: 2, mimeType: 'application/pdf' });
  expect(Buffer.from(pdf.base64, 'base64').toString('latin1')).toContain(
    '/MediaBox [0 0 144 144]',
  );
  // The cover alone: the photo out to its edges, white letters low on it.
  const cover = await book([wide], {
    ...small,
    cover: { title: 'TRIP', color: '#ffffff' },
    format: 'jpeg',
  });
  expect(cover).toMatchObject({ pages: 1, mimeType: 'image/jpeg' });
  const picture = await decode(page, cover, [
    [0.02, 0.02],
    // Over the band the title is in, its lower part.
    ...Array.from(
      { length: 400 },
      (_, i): Point => [
        0.3 + (i % 40) * 0.01,
        0.62 + Math.floor(i / 40) * 0.02,
      ],
    ),
  ]);
  expect([picture.width, picture.height]).toEqual([200, 200]);
  const [corner, ...letters] = picture.pixels;
  expect(red(corner)).toBe(true);
  expect(letters.some(lettered)).toBe(true);
  // Set where it is put, larger, in a type of its own, with more words
  // on the cover as page text 0: white at the top and at the bottom now,
  // none where the title was.
  const placed = await book([wide], {
    ...small,
    cover: {
      title: 'TRIP',
      color: '#ffffff',
      font: 'serif',
      weight: 700,
      tracking: 10,
      size: 30,
      at: 0.05,
      align: 'left',
    },
    texts: [
      {
        page: 0,
        text: 'MMMMMMMM',
        position: 'bottom',
        align: null,
        size: null,
        color: '#ffffff',
      },
    ],
    format: 'jpeg',
  });
  const grid = (top: number, rows: number) =>
    Array.from(
      { length: rows * 40 },
      (_, i): Point => [
        0.02 + (i % 40) * 0.024,
        top + Math.floor(i / 40) * 0.02,
      ],
    );
  const set = await decode(page, placed, [
    ...grid(0.06, 10),
    ...grid(0.62, 5),
    ...grid(0.78, 10),
  ]);
  const top = set.pixels.slice(0, 400);
  const was = set.pixels.slice(400, 600);
  const bottom = set.pixels.slice(600);
  expect(top.filter(lettered).length).toBeGreaterThan(20);
  expect(was.some(lettered)).toBe(false);
  expect(bottom.some(lettered)).toBe(true);
  // A page a photo, in their margins, as JPEG pages in a ZIP.
  const two = await book([wide, tall], {
    ...small,
    margin: 0.25,
    layouts: ['one'],
    format: 'jpeg',
  });
  expect(two).toMatchObject({ pages: 2, mimeType: 'application/zip' });
  // Each page says its paper's resolution, so it prints 2 inches wide.
  const pages = unzip(Buffer.from(two.base64, 'base64'));
  expect(pages.map((each) => density(each.bytes))).toEqual([100, 100]);
  expect(density(Buffer.from(cover.base64, 'base64'))).toBe(100);
});

test('a book lays a photo across two facing pages, words and a faded photo behind', async ({
  page,
}) => {
  const { wide, tall } = await photos(page);
  // Red on the left, blue on the right.
  const split = await newCanvas(page, 800, 400, '#ff0000', 'Split');
  await callTool(
    page,
    'add_layer',
    {
      photoId: split,
      toolId: 'layer:shape',
      values: {
        shape: 'rect',
        fill: '#0000ff',
        placement: { x: 0.5, y: 0, width: 0.5, height: 1, rotation: 0 },
      },
      layerId: null,
    },
    'auto',
  );
  const book = async (ids: string[], settings: Record<string, unknown>) => {
    const result = await callTool(
      page,
      'book_photos',
      { photoIds: ids, settings, save: null },
      'ask',
    );
    if (result.isError) throw new Error(`book_photos failed: ${result.text}`);
    const [file] = result.content as unknown as {
      resource?: { blob: string };
    }[];
    return {
      ...(JSON.parse(result.text) as Omit<Printed, 'base64'>),
      base64: file.resource?.blob ?? '',
    };
  };
  const small = {
    size: { width: 2, height: 2, unit: 'in' },
    ppi: 100,
    margin: 0,
    pageNumbers: false,
    format: 'jpeg',
  };
  const spread = await book([split], { ...small, layouts: ['spread'] });
  expect(spread).toMatchObject({ pages: 2, mimeType: 'application/zip' });
  const [left, right] = await Promise.all(
    unzip(Buffer.from(spread.base64, 'base64')).map((each) =>
      decode(
        page,
        { base64: each.bytes.toString('base64'), mimeType: 'image/jpeg' },
        [[0.5, 0.5]],
      ),
    ),
  );
  expect(red(left.pixels[0]), `${left.pixels[0]}`).toBe(true);
  expect(blue(right.pixels[0]), `${right.pixels[0]}`).toBe(true);
  // A small photo in wide margins, the tall blue one faded behind, dark
  // words at the top.
  const words = await book([wide], {
    ...small,
    margin: 0.6,
    layouts: ['one'],
    backdrop: { photo: tall, opacity: 50 },
    texts: [
      {
        page: 1,
        text: 'MMMMMMMM',
        position: 'top',
        align: null,
        size: 20,
        color: '#000000',
      },
    ],
  });
  const picture = await decode(page, words, [
    [0.5, 0.95],
    ...Array.from({ length: 40 }, (_, i): Point => [0.3 + i * 0.01, 0.36]),
  ]);
  const [margin, ...top] = picture.pixels;
  // Half blue over white in the margin.
  const [r, g, b] = margin;
  expect(b > 200 && r > 90 && r < 170 && g > 90 && g < 170, `${margin}`).toBe(
    true,
  );
  expect(top.some(dark), `${top}`).toBe(true);
});
