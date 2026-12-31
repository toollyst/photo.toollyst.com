import type { Page } from '@playwright/test';

import { expect, test, zipNames } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  near,
  photoOf,
  start,
} from '../agent';

/*
 * Artboards (Illustrator's): one design, several named pages on one
 * canvas. export gives a file per page: a ZIP of images, a ZIP of SVGs,
 * a PDF with a page per page (vector, or the raster PDF output with the
 * artboards as its pages). Canvas size grows or cuts the canvas around
 * the picture, and what is on it keeps its pixels.
 */

/** A new canvas of `pages` pages of 300 × 200, 50 apart; what new_canvas said. */
async function cards(page: Page, pages: number) {
  await start(page);
  return call(page, 'new_canvas', {
    width: 300,
    height: 200,
    background: '#ffffff',
    name: 'cards',
    pages,
    gap: 50,
  });
}

const artboards = (page: Page, args: Record<string, unknown>) =>
  call(page, 'artboards', {
    photoId: null,
    which: null,
    name: null,
    rect: null,
    gap: null,
    art: null,
    ...args,
  });

const pageCount = (pdf: Buffer) =>
  pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;

test('a new canvas with pages lays them out and says where each is', async ({
  page,
}) => {
  const made = await cards(page, 3);
  expect(made).toMatchObject({ width: 1000, height: 200 });
  expect(
    (made.artboards as { name: string; x: number }[]).map(({ name, x }) => [
      name,
      x,
    ]),
  ).toEqual([
    ['Artboard 1', 0],
    ['Artboard 2', 350],
    ['Artboard 3', 700],
  ]);
  const photo = await photoOf(page);
  expect(photo.artboards).toHaveLength(3);
});

test('artboards export as a ZIP of images, one per page, by name', async ({
  page,
}) => {
  await cards(page, 3);
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 1, 1),
  });
  const file = await exported(page);
  // The file is named after the canvas, "cards".
  expect(file.name).toBe('cards.zip');
  expect(zipNames(file.bytes)).toEqual([
    'cards-01-Artboard 1.png',
    'cards-02-Artboard 2.png',
    'cards-03-Artboard 3.png',
  ]);
});

test('artboards export as a ZIP of SVGs and as a vector PDF of pages', async ({
  page,
}) => {
  await cards(page, 2);
  await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.05, 0.1, 0.2, 0.8),
  });
  const svgs = await exported(page, { format: 'svg' });
  expect(svgs.name).toBe('cards.zip');
  expect(zipNames(svgs.bytes)).toEqual([
    'cards-01-Artboard 1.svg',
    'cards-02-Artboard 2.svg',
  ]);
  // The second page looks at its own part of the canvas.
  const second = svgs.bytes.toString('utf8');
  expect(second).toContain('viewBox="0 0 300 200"');
  expect(second).toContain('<g transform="translate(-350 0)">');

  const pdf = await exported(page, { format: 'pdf' });
  expect(pdf.mimeType).toBe('application/pdf');
  expect(pageCount(pdf.bytes)).toBe(2);
  expect(pdf.bytes.toString('latin1')).toContain('/Count 2');
});

test('the PDF output makes a page of each artboard', async ({ page }) => {
  await cards(page, 3);
  await addLayer(page, 'layer:pdf');
  const file = await exported(page);
  expect(file.mimeType).toBe('application/pdf');
  expect(file.name).toBe('cards.pdf');
  expect(pageCount(file.bytes)).toBe(3);
});

test('the artboards tool adds, renames and lists pages', async ({ page }) => {
  await cards(page, 2);
  const added = await artboards(page, { action: 'add', name: 'Back cover' });
  // A page like the last, 100 px to its right: the canvas grew for it.
  expect(added.canvas).toEqual({ width: 1050, height: 200 });
  await artboards(page, { action: 'change', which: 0, name: 'Cover' });
  const listed = await artboards(page, { action: 'list' });
  expect(
    (listed.artboards as { name: string }[]).map((board) => board.name),
  ).toEqual(['Cover', 'Artboard 2', 'Back cover']);
  const file = await exported(page);
  expect(zipNames(file.bytes)).toHaveLength(3);
});

test('a new page keeps what is on the canvas where it was', async ({
  page,
}) => {
  await cards(page, 1);
  // A red band over the right half of the one page.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.5, 0, 0.5, 1),
  });
  await artboards(page, { action: 'add', gap: 0 });
  await artboards(page, { action: 'remove', which: 1 });
  // The canvas grew to twice its width, and the one page left saves on
  // its own: the band is still on its right half.
  const file = await exported(page);
  expect(file.name).toBe('cards-01-Artboard 1.png');
  const [left, band] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(left, [255, 255, 255])).toBe(true);
  expect(near(band, [255, 0, 0])).toBe(true);
});

test('canvas size grows the canvas around the picture, layers kept in place', async ({
  page,
}) => {
  await start(page);
  await call(page, 'new_canvas', {
    width: 200,
    height: 100,
    background: '#0000ff',
    name: 'blue',
    pages: null,
    gap: null,
  });
  // A red square on the right half of the picture.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.5, 0, 0.5, 1),
  });
  const sized = await call(page, 'canvas_size', {
    photoId: null,
    width: 400,
    height: 100,
    anchor: 'right',
    color: '#ffffff',
    fill: null,
    reveal: null,
  });
  expect(sized.canvas).toEqual({ width: 400, height: 100 });
  const file = await exported(page);
  expect(file.mimeType).toBe('image/png');
  // White new space on the left, then the blue picture, then the square.
  const [space, picture, square] = await colorsAt(page, [
    [0.25, 0.5],
    [0.6, 0.5],
    [0.9, 0.5],
  ]);
  expect(near(space, [255, 255, 255])).toBe(true);
  expect(near(picture, [0, 0, 255])).toBe(true);
  expect(near(square, [255, 0, 0])).toBe(true);
});

test('reveal all grows the canvas round a layer past its edge, and a page fits its art', async ({
  page,
}) => {
  await start(page);
  await call(page, 'new_canvas', {
    width: 200,
    height: 100,
    background: '#0000ff',
    name: 'blue',
    pages: null,
    gap: null,
  });
  // A red square half past the right edge: 100 px of it on, 100 px off.
  const square = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.5, 0, 1, 1),
  });
  const revealed = await call(page, 'canvas_size', {
    photoId: null,
    width: null,
    height: null,
    anchor: null,
    color: null,
    fill: null,
    reveal: true,
  });
  expect(revealed.canvas).toEqual({ width: 300, height: 100 });
  await exported(page);
  // The blue picture, the square across, and its part that was off.
  const [picture, on, off] = await colorsAt(page, [
    [0.2, 0.5],
    [0.5, 0.5],
    [0.9, 0.5],
  ]);
  expect(near(picture, [0, 0, 255])).toBe(true);
  expect(near(on, [255, 0, 0])).toBe(true);
  expect(near(off, [255, 0, 0])).toBe(true);
  // A page round the square: Fit to Selected Art.
  await artboards(page, { action: 'add', gap: 0 });
  const fitted = await artboards(page, {
    action: 'fit',
    which: 0,
    art: [square.stepId as string],
  });
  expect((fitted.artboards as { x: number; width: number }[])[0]).toMatchObject(
    { x: 100, width: 200 },
  );
});
