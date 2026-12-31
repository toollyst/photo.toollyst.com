import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Page } from '@playwright/test';

import { callTool, expect, type TestFile, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  near,
  newCanvas,
  openImage,
  pasteFile,
  photoOf,
  photos,
  refused,
  start,
  textOf,
} from '../agent';

/*
 * PDF files open as drawings, as Illustrator opens them: a photo per page,
 * its vectors as layers. pdf.js, which the editor loads from jsDelivr, is
 * served from node_modules at the same version; the PDFs are the app's own
 * vector PDFs.
 */

const pdfjs = dirname(require.resolve('pdfjs-dist/package.json'));

/** Serves pdf.js and its worker in place of jsDelivr; counts the asks. */
async function standInPdfJs(page: Page) {
  const library = readFileSync(join(pdfjs, 'build/pdf.js'), 'utf8');
  const worker = readFileSync(join(pdfjs, 'build/pdf.worker.min.js'), 'utf8');
  const asked = { count: 0 };
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/pdfjs-dist@*/**', (route) => {
      asked.count++;
      const isWorker = route.request().url().includes('pdf.worker');
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: isWorker
          ? worker
          : `const module = { exports: {} };\nconst exports = module.exports;\n${library}\nexport default module.exports;`,
      });
    });
  return asked;
}

const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const WHITE = [255, 255, 255];

/** A vector PDF of a red square and a blue circle on white, 200 × 100. */
async function drawingPdf(
  page: Page,
  pages: number | null = null,
  format: 'pdf' | 'pdfx' | 'pdfx1a' = 'pdf',
  before?: () => Promise<unknown>,
) {
  await call(page, 'new_canvas', {
    width: 200,
    height: 100,
    background: '#ffffff',
    name: 'Card',
    pages,
    gap: null,
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.2, 0.25, 0.5),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.6, 0.2, 0.25, 0.5),
  });
  await before?.();
  const file = await exported(page, { format });
  expect(file.mimeType).toBe('application/pdf');
  return {
    name: 'card.pdf',
    mimeType: 'application/pdf',
    buffer: file.bytes,
  } satisfies TestFile;
}

test('a PDF opens as its page’s shape, its shapes as layers', async ({
  page,
}) => {
  const asked = await standInPdfJs(page);
  await start(page);
  const file = await drawingPdf(page);
  const before = (await photos(page)).length;

  const id = await openImage(page, file);
  const opened = (await photos(page)).find((each) => each.photoId === id);
  // As an SVG opens: the page's shape, at least 1000 px on its long side.
  expect(opened).toMatchObject({ name: 'card.png', width: 1000, height: 500 });
  expect((await photos(page)).length).toBe(before + 1);
  expect(asked.count).toBeGreaterThan(0);

  // Drawn again from its vectors: the colours where they were.
  const layers = textOf(await photoOf(page, id, 'layers'));
  expect(layers).toMatch(/layer:(path|shape)/);
  const [square, circle, paper] = await colorsAt(
    page,
    [
      [0.22, 0.45],
      [0.72, 0.45],
      [0.48, 0.9],
    ],
    id,
  );
  expect(near(square, RED, 8), `${square}`).toBe(true);
  expect(near(circle, BLUE, 8), `${circle}`).toBe(true);
  expect(near(paper, WHITE, 8), `${paper}`).toBe(true);
});

test('each page of a PDF opens as its own photo, pasted too', async ({
  page,
}) => {
  await standInPdfJs(page);
  await start(page);
  // Two artboards: a PDF of two pages.
  const file = await drawingPdf(page, 2);

  const opened = await call(page, 'open_image', {
    name: file.name,
    mimeType: file.mimeType,
    data: file.buffer.toString('base64'),
    photoId: null,
  });
  const pages = opened.pages as string[];
  expect(pages).toHaveLength(2);
  expect(opened.photoId).toBe(pages[0]);
  const names = (await photos(page))
    .filter((each) => pages.includes(each.photoId))
    .map((each) => each.name);
  expect(names.sort()).toEqual(['card 1.png', 'card 2.png']);

  // Pasted, as copied from another app.
  const pasted = await pasteFile(page, { ...file, name: 'pasted.pdf' });
  expect(
    (await photos(page)).find((each) => each.photoId === pasted),
  ).toBeTruthy();
});

test('a PDF/X-4 file names its press and opens as the plain one does', async ({
  page,
}) => {
  await standInPdfJs(page);
  await start(page);
  const file = await drawingPdf(page, null, 'pdfx');
  const text = file.buffer.toString('latin1');
  expect(text.startsWith('%PDF-1.6\n')).toBe(true);
  expect(text).toContain('/GTS_PDFXVersion (PDF/X-4)');
  expect(text).toMatch(/\/OutputIntents \[\d+ 0 R\]/);
  expect(text).toContain('/OutputCondition (Custom CMYK');
  expect(text).toContain('/TrimBox [0 0 150 75]');
  expect(text).not.toMatch(/\/(ColorSpace|CS) \/DeviceRGB/);

  const id = await openImage(page, { ...file, name: 'card-x4.pdf' });
  const [square, circle, paper] = await colorsAt(
    page,
    [
      [0.22, 0.45],
      [0.72, 0.45],
      [0.48, 0.9],
    ],
    id,
  );
  expect(near(square, RED, 8), `${square}`).toBe(true);
  expect(near(circle, BLUE, 8), `${circle}`).toBe(true);
  expect(near(paper, WHITE, 8), `${paper}`).toBe(true);
});

test('a PDF/X-4 page is as big as the document’s resolution says, its bleed in millimetres', async ({
  page,
}) => {
  await start(page);
  // 300 ppi and a 3 mm bleed, in one go: the bleed read at 300 ppi (35.4 px).
  const file = await drawingPdf(page, null, 'pdfx', () =>
    call(page, 'guides', {
      photoId: null,
      action: 'settings',
      guides: null,
      layout: null,
      ids: null,
      grid: null,
      settings: { ppi: 300, units: 'mm', bleed: '3mm' },
      perspective: null,
    }),
  );
  const text = file.buffer.toString('latin1');
  // 200 × 100 px at 300 ppi: 48 × 24 points, cut 3 mm (8.5 pt) in.
  expect(text).toContain('/MediaBox [0 0 48 24]');
  expect(text).toContain('/TrimBox [8.5 8.5 39.5 15.5] /BleedBox [0 0 48 24]');
});

test('a PDF/X-1a file is the flattened picture in the press’s ink, trimmed its bleed in', async ({
  page,
}) => {
  await standInPdfJs(page);
  await start(page);
  const file = await drawingPdf(page, null, 'pdfx1a', () =>
    call(page, 'guides', {
      photoId: null,
      action: 'settings',
      guides: null,
      layout: null,
      ids: null,
      grid: null,
      settings: { bleed: 10 },
      perspective: null,
    }),
  );
  const text = file.buffer.toString('latin1');
  expect(text.startsWith('%PDF-1.4\n')).toBe(true);
  expect(text).toContain('/GTS_PDFXVersion (PDF/X-1a:2003)');
  expect(text).toContain('/ColorSpace /DeviceCMYK');
  expect(text).not.toMatch(/ICCBased|DeviceRGB \/|\/SMask/);
  // 72 pixels an inch: the page in points as the picture is in pixels.
  expect(text).toContain('/TrimBox [10 10 190 90] /BleedBox [0 0 200 100]');

  const id = await openImage(page, { ...file, name: 'card-x1a.pdf' });
  const [square, paper] = await colorsAt(
    page,
    [
      [0.22, 0.45],
      [0.48, 0.9],
    ],
    id,
  );
  // Read back as plain CMYK: still red, the paper white.
  expect(square[0] - square[1], `${square}`).toBeGreaterThan(80);
  expect(near(paper, WHITE, 8), `${paper}`).toBe(true);
});

test('a book of photos opens back, a picture to a page', async ({ page }) => {
  await standInPdfJs(page);
  await start(page);
  // A red photo and a blue one, made into a 12 × 12 inch book at 100 ppi:
  // its pages are JPEG pictures, 1200 px a side.
  const red = await newCanvas(page, 300, 200, '#ff0000', 'Red');
  const blue = await newCanvas(page, 300, 200, '#0000ff', 'Blue');
  const made = await callTool(
    page,
    'book_photos',
    {
      photoIds: [red, blue],
      settings: {
        size: { width: 12, height: 12, unit: 'in' },
        ppi: 100,
        margin: 0,
        pageNumbers: false,
        layouts: ['one'],
        background: '#ffffff',
        format: 'pdf',
      },
      save: null,
    },
    'ask',
  );
  expect(JSON.parse(made.text)).toMatchObject({ pages: 2 });
  const [file] = made.content as unknown as { resource?: { blob: string } }[];
  const opened = await call(page, 'open_image', {
    name: 'book.pdf',
    mimeType: 'application/pdf',
    data: file.resource?.blob ?? '',
    photoId: null,
  });
  const pages = opened.pages as string[];
  expect(pages).toHaveLength(2);
  const [middle] = await colorsAt(page, [[0.5, 0.5]], pages[1]);
  expect(near(middle, BLUE, 12), `${middle}`).toBe(true);
});

test('an Illustrator file saved PDF compatible opens as its drawing', async ({
  page,
}) => {
  await standInPdfJs(page);
  await start(page);
  // Illustrator's .ai with Create PDF Compatible File on is a PDF inside.
  const pdf = await drawingPdf(page);
  const file = {
    name: 'card.ai',
    mimeType: 'application/illustrator',
    buffer: pdf.buffer,
  } satisfies TestFile;

  const id = await openImage(page, file);
  const opened = (await photos(page)).find((each) => each.photoId === id);
  expect(opened).toMatchObject({ name: 'card.png', width: 1000, height: 500 });
  expect(textOf(await photoOf(page, id, 'layers'))).toMatch(
    /layer:(path|shape)/,
  );
  const [square] = await colorsAt(page, [[0.22, 0.45]], id);
  expect(near(square, RED, 8), `${square}`).toBe(true);

  // Pasted as a file named .ai, whatever type the system gives it.
  const pasted = await pasteFile(page, {
    ...file,
    name: 'poster.ai',
    mimeType: '',
  });
  expect(
    (await photos(page)).find((each) => each.photoId === pasted),
  ).toMatchObject({ name: 'poster.png' });
});

test('a file that is not a PDF is refused', async ({ page }) => {
  await standInPdfJs(page);
  await start(page);
  await newCanvas(page, 50, 50);
  const before = (await photos(page)).length;
  const said = await refused(page, 'open_image', {
    name: 'broken.pdf',
    mimeType: 'application/pdf',
    data: Buffer.from('not a pdf at all').toString('base64'),
    photoId: null,
  });
  expect(said).toContain('broken.pdf');
  expect((await photos(page)).length).toBe(before);
});
