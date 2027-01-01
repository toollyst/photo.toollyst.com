import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { importDrawn, libraryOf } from './library';

/*
 * A scan of several photos split into one photo each, on the scan's own
 * file (docs/build/items/N-27.md).
 */

test.use({ diskProfile: true });

/** The photos on the scan drawn below: its middle, its size in pixels, its turn, its color. */
const LAID = [
  { x: 500, y: 520, width: 760, height: 520, turn: 4.2, color: '#b0402a' },
  { x: 1350, y: 560, width: 520, height: 740, turn: -6.5, color: '#2a6ab0' },
  { x: 480, y: 1600, width: 560, height: 820, turn: 1.4, color: '#2e8a4a' },
  { x: 1300, y: 1650, width: 760, height: 560, turn: -11, color: '#8a5ab0' },
];

/** Draws a scan of them on a white lid, in the folder that is imported. */
const drawScan = (page: Page) =>
  page.evaluate(async (laid) => {
    const canvas = new OffscreenCanvas(1800, 2300);
    const c = canvas.getContext('2d');
    if (!c) throw new Error('no canvas');
    c.fillStyle = '#f6f6f3';
    c.fillRect(0, 0, 1800, 2300);
    for (const { x, y, width, height, turn, color } of laid) {
      c.save();
      c.translate(x, y);
      c.rotate((turn * Math.PI) / 180);
      c.fillStyle = color;
      c.fillRect(-width / 2, -height / 2, width, height);
      for (let i = 0; i < 60; i++) {
        c.fillStyle = `hsl(${i * 37} 40% ${20 + ((i * 13) % 50)}%)`;
        c.fillRect(
          -width / 2 + 40 + ((i * 97) % (width - 140)),
          -height / 2 + 40 + ((i * 61) % (height - 140)),
          60,
          40,
        );
      }
      c.restore();
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('mine', { create: true });
    const file = await folder.getFileHandle('scan.png', { create: true });
    const writing = await file.createWritable();
    await writing.write(blob);
    await writing.close();
  }, LAID);

async function askOf(page: Page, name: string) {
  const library = libraryOf(page);
  await library.press(name).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Split a scan…' }).click();
  return page.getByRole('dialog', { name: 'Photos on a scan' });
}

test('the photos on a scan are found, and made one photo each, straight and on the scan’s own file', async ({
  page,
}) => {
  await page.goto('/');
  await drawScan(page);
  await importDrawn(page, []);
  const library = libraryOf(page);
  await expect(library.cells).toHaveCount(1);
  const dialog = await askOf(page, 'scan.png');
  await expect(dialog.getByText('4 photos on scan.png')).toBeVisible();
  await dialog.getByRole('button', { name: 'Make 4 photos' }).click();
  await expect(library.cells).toHaveCount(5);
  await expect(dialog).toBeHidden();
  // The first of them first, as they are read on the scan.
  const names = await library.cells
    .locator('[data-photo-press]')
    .evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')));
  expect(names.map((name) => name?.split(/[,.]/)[0])).toEqual([
    'scan 1',
    'scan 2',
    'scan 3',
    'scan 4',
    'scan',
  ]);
  // No pixel was copied: each has the scan's file, and nothing of its own but its picture.
  const kept = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const works = await root.getDirectoryHandle('works');
    const refs = new Set<string>();
    let assets = 0;
    for await (const [, folder] of works.entries()) {
      if (folder.kind !== 'directory') continue;
      const file = await (folder as FileSystemDirectoryHandle)
        .getFileHandle('work.json')
        .then((handle) => handle.getFile())
        .catch(() => null);
      if (!file) continue;
      const record = JSON.parse(await file.text());
      refs.add(record.source.ref);
      assets += record.assets.length;
    }
    return { refs: refs.size, assets };
  });
  expect(kept).toEqual({ refs: 1, assets: 0 });
  // Each opens straight, as large as it lies on the scan, with no lid at its corners.
  for (const [index, { width, height, color }] of LAID.entries()) {
    await library.press(`scan ${index + 1}.png`).dblclick();
    await expect(ui(page).stage).toBeVisible();
    const seen = await callTool(
      page,
      'sample',
      {
        photoId: null,
        points: [
          { x: 0.008, y: 0.008 },
          { x: 0.992, y: 0.008 },
          { x: 0.992, y: 0.992 },
          { x: 0.008, y: 0.992 },
        ],
        size: null,
        region: null,
        upTo: null,
      },
      'ask',
    );
    expect(seen.isError, seen.text).toBeFalsy();
    const { size, samples } = seen.data as {
      size: { width: number; height: number };
      samples: { hex: string }[];
    };
    expect(Math.abs(size.width - width)).toBeLessThanOrEqual(4);
    expect(Math.abs(size.height - height)).toBeLessThanOrEqual(4);
    for (const { hex } of samples) expect(near(hex, color)).toBeLessThan(12);
    await page.goBack();
    await expect(library.cells).toHaveCount(5);
  }
});

/** How far apart two colors are, in the channel that differs most. */
function near(a: string, b: string) {
  const of = (hex: string) =>
    [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const [one, two] = [of(a), of(b)];
  return Math.max(...one.map((value, i) => Math.abs(value - two[i])));
}

test('what was found can be moved, taken off and added to first, and all of it is one thing to undo', async ({
  page,
}) => {
  await page.goto('/');
  await drawScan(page);
  await importDrawn(page, []);
  const library = libraryOf(page);
  const dialog = await askOf(page, 'scan.png');
  await expect(dialog.getByText('4 photos on scan.png')).toBeVisible();
  const scan = dialog.getByRole('region', { name: 'The scan' });
  const area = await scan.boundingBox();
  if (!area) throw new Error('The scan doesn’t show.');
  const at = (x: number, y: number) =>
    [
      area.x + (x / 1800) * area.width,
      area.y + (y / 2300) * area.height,
    ] as const;

  // The second is taken off by its key, the third by the button.
  await dialog.getByRole('button', { name: 'Photo 2' }).click();
  await page.keyboard.press('Delete');
  await expect(dialog.getByText('3 photos on scan.png')).toBeVisible();
  await page.mouse.click(...at(480, 1600));
  await dialog.getByRole('button', { name: 'Remove the box' }).click();
  await expect(dialog.getByText('2 photos on scan.png')).toBeVisible();
  // One is drawn where the second was.
  await page.mouse.move(...at(1700, 1020));
  await page.mouse.down();
  await page.mouse.move(...at(1500, 800), { steps: 4 });
  await page.mouse.move(...at(1100, 300), { steps: 4 });
  await page.mouse.up();
  await expect(dialog.getByText('3 photos on scan.png')).toBeVisible();
  // Its bottom edge is pulled up; a drag called off leaves it as it was.
  await page.mouse.move(...at(1400, 1020));
  await page.mouse.down();
  await page.mouse.move(...at(1400, 900), { steps: 4 });
  await page.mouse.up();
  await page.mouse.move(...at(1400, 600));
  await page.mouse.down();
  await page.mouse.move(...at(1200, 1200), { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Make 3 photos' }).click();
  await expect(library.cells).toHaveCount(4);
  const sizes = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const works = await root.getDirectoryHandle('works');
    const all: string[] = [];
    for await (const [, folder] of works.entries()) {
      if (folder.kind !== 'directory') continue;
      const own = folder as FileSystemDirectoryHandle;
      const file = await (await own.getFileHandle('work.json')).getFile();
      const { name, thumb } = JSON.parse(await file.text());
      all.push(`${name} ${(thumb.width / thumb.height).toFixed(1)}`);
    }
    return all.sort();
  });
  // Drawn 600 by 600 or so, and its edge pulled.
  expect(sizes).toContain('scan 3.png 1.0');
  // All of it is taken back at once.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(library.cells).toHaveCount(1);
  await expect(library.press('scan.png')).toBeVisible();
});

test('an agent finds the photos on a scan, and makes them', async ({
  page,
}) => {
  await page.goto('/');
  await drawScan(page);
  await importDrawn(page, []);
  const library = libraryOf(page);
  const id = await library.cells.first().getAttribute('data-photo');
  const found = (
    await callTool(page, 'virtual_copy', { id, scan: 'find' }, 'propose')
  ).data as { found: { turn: number; width: number }[] };
  expect(found.found.map(({ turn }) => turn)).toHaveLength(4);
  for (const [i, { turn }] of LAID.entries()) {
    expect(Math.abs(found.found[i].turn - turn)).toBeLessThan(0.3);
  }
  const split = (
    await callTool(page, 'virtual_copy', { id, scan: 'split' }, 'auto')
  ).data as { workIds: string[] };
  expect(split.workIds).toHaveLength(4);
  await expect(library.cells).toHaveCount(5);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 780 } });
  test('the boxes and their buttons are within the page', async ({ page }) => {
    await page.goto('/');
    await drawScan(page);
    await importDrawn(page, []);
    const dialog = await askOf(page, 'scan.png');
    await expect(dialog.getByText('4 photos on scan.png')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expect(
      dialog.getByRole('button', { name: 'Make 4 photos' }),
    ).toBeInViewport();
  });
});
