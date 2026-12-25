import type { Page } from '@playwright/test';

import {
  call,
  exported,
  openImage,
  photoOf,
  pngSize,
  start,
} from './engine/agent';
import { expect, expectNoCutText, settle, test, ui } from './fixtures';
import { sheetPhoto, type XY } from './sheet-photo';

/*
 * The perspective crop (docs/build/items/S-15.md): four corners put on a
 * sheet seen from the side by hand, which comes out as seen face on, in its
 * own shape.
 */

const SIZE = { width: 1200, height: 900 };
const A4: XY = [210, 297];

const stage = (page: Page) => page.locator('[data-corner-stage]');
const corner = (page: Page, at: number) =>
  stage(page).locator(`[data-corner="${at}"]`);
const options = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'Perspective crop' });

/** Where a place of the photo is on the screen while its corners are put, 0–1. */
async function onStage(page: Page, [x, y]: XY): Promise<XY> {
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('no corners');
  return [box.x + box.width * x, box.y + box.height * y];
}

/** Drags a corner from where it is to a place of the photo. */
async function put(page: Page, at: number, to: XY) {
  const box = await corner(page, at).boundingBox();
  if (!box) throw new Error('no corner');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(...(await onStage(page, to)), { steps: 5 });
  await page.mouse.up();
}

type Step = { id: string; toolId: string; values: Record<string, unknown> };
const canvas = async (page: Page): Promise<Step[]> =>
  ((await photoOf(page, null, 'layers')) as { canvas?: Step[] }).canvas ?? [];
const tools = async (page: Page) =>
  (await canvas(page)).map(({ toolId }) => toolId);

async function take(page: Page) {
  await page.keyboard.press('Shift+c');
  await expect(stage(page)).toBeVisible();
}

test('a sheet leaning away comes out in its own shape, from the lens the file names', async ({
  page,
}) => {
  await start(page);
  const { file, corners } = sheetPhoto({
    ...SIZE,
    paper: A4,
    focal: 26,
    lean: 45,
  });
  await openImage(page, file);
  await take(page);
  for (const [k, at] of corners.entries()) await put(page, k, at);
  await expect(options(page).getByRole('status')).toHaveAttribute(
    'data-shape-by',
    'lens',
  );
  // Nothing is on the photo until it is done.
  expect(await canvas(page)).toEqual([]);
  await options(page).getByRole('button', { name: 'Done' }).click();
  await expect(stage(page)).toHaveCount(0);
  expect(await tools(page)).toEqual(['layer:perspective-crop']);
  const { width, height } = pngSize((await exported(page)).bytes);
  expect(Math.abs(width / height / (210 / 297) - 1)).toBeLessThan(0.03);
  // What stood in for it is gone, and the stage says its size.
  await expect(page.locator('[data-framed]')).toHaveCount(0);
  await expect(
    ui(page).stage.getByText(`${width} × ${height}`, { exact: true }),
  ).toBeVisible();

  // One undo, and the photo is whole.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => canvas(page)).toEqual([]);
});

test('without a lens in the file, a sheet leaning one way is a guess, and says so; its paper is picked', async ({
  page,
}) => {
  await start(page);
  const { file, corners } = sheetPhoto({
    ...SIZE,
    paper: A4,
    focal: 50,
    says: false,
    lean: 40,
  });
  await openImage(page, file);
  await take(page);
  for (const [k, at] of corners.entries()) await put(page, k, at);
  const pane = options(page);
  await expect(pane.getByRole('status')).toHaveAttribute(
    'data-shape-by',
    'guess',
  );
  await expect(pane.getByText(/This is a guess/)).toBeVisible();
  await pane.getByRole('button', { name: 'A4' }).click();
  await expect(pane.getByText(/This is a guess/)).toHaveCount(0);
  await expectNoCutText(page, 'Perspective crop');
  await pane.getByRole('button', { name: 'Done' }).click();
  await expect(stage(page)).toHaveCount(0);
  const { width, height } = pngSize((await exported(page)).bytes);
  expect(Math.abs(width - (height * 210) / 297)).toBeLessThanOrEqual(1);
});

test('corners that cross or meet are not put, and it says why; Escape drops, and Undo gives it back', async ({
  page,
}) => {
  await start(page);
  await openImage(
    page,
    sheetPhoto({ ...SIZE, paper: A4, focal: 26, lean: 20 }).file,
  );
  await take(page);
  await put(page, 0, [0.2, 0.2]);
  await put(page, 1, [0.1, 0.9]);
  await expect(page.getByText('The edges would cross.')).toBeVisible();
  const at = async (k: number) => {
    const box = await corner(page, k).boundingBox();
    const [left, top] = await onStage(page, [0, 0]);
    const whole = await stage(page).boundingBox();
    if (!box || !whole) throw new Error('no corner');
    return [
      (box.x + box.width / 2 - left) / whole.width,
      (box.y + box.height / 2 - top) / whole.height,
    ].map((n) => Math.round(n * 50) / 50);
  };
  expect(await at(1)).toEqual([1, 0]);
  expect(await at(0)).toEqual([0.2, 0.2]);

  // Pressed, then pressed where it goes; and by the arrows.
  await corner(page, 2).click();
  await expect(corner(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(...(await onStage(page, [0.8, 0.7])));
  expect(await at(2)).toEqual([0.8, 0.7]);
  await corner(page, 3).focus();
  const [x] = await at(3);
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  expect((await at(3))[0]).toBeGreaterThan(x + 0.04);

  // Undo takes back the last thing done to them, and the arrows were one.
  await page.keyboard.press('ControlOrMeta+z');
  expect((await at(3))[0]).toBe(x);
  await page.keyboard.press('Escape');
  expect(await at(0)).toEqual([0, 0]);
  expect(await canvas(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(stage(page)).toHaveCount(0);
  expect(await canvas(page)).toEqual([]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(stage(page)).toBeVisible();
  expect(await at(0)).toEqual([0.2, 0.2]);
});

test('a cropped, straightened photo shows whole while its corners are put, and has neither after', async ({
  page,
}) => {
  await start(page);
  const { file } = sheetPhoto({ ...SIZE, paper: A4, focal: 26, lean: 20 });
  await openImage(page, file);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:transform',
    values: { rotate: 90, angle: 4 },
    layerId: null,
  });
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: { area: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } },
    layerId: null,
  });
  await settle(page);
  const before = await canvas(page);
  await take(page);
  // All of it, on its side as it is seen: taller than wide.
  const box = await stage(page).boundingBox();
  expect(
    Math.abs((box?.width ?? 0) / (box?.height ?? 1) - 900 / 1200),
  ).toBeLessThan(0.01);
  await expect(page.locator('[data-whole="drawn"]')).toBeVisible();
  // Put down as it is, nothing changed.
  await page.keyboard.press('Escape');
  await expect(stage(page)).toHaveCount(0);
  await expect(page.locator('[data-whole]')).toHaveCount(0);
  expect(await canvas(page)).toEqual(before);

  await take(page);
  await put(page, 0, [0.1, 0.1]);
  await put(page, 2, [0.9, 0.9]);
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveCount(0);
  expect(await tools(page)).toEqual([
    'layer:perspective-crop',
    'layer:transform',
  ]);
  const [, turn] = await canvas(page);
  expect(turn.values.rotate).toBe(90);
  expect(turn.values.angle ?? 0).toBe(0);
  // Taken again, its corners are where they were put, and one alone moves.
  await take(page);
  const place = async (k: number) => {
    const [at, whole] = [
      await corner(page, k).boundingBox(),
      await stage(page).boundingBox(),
    ];
    if (!at || !whole) throw new Error('no corner');
    return [
      (at.x + at.width / 2 - whole.x) / whole.width,
      (at.y + at.height / 2 - whole.y) / whole.height,
    ].map((n) => Math.round(n * 100) / 100 + 0);
  };
  expect(await place(0)).toEqual([0.1, 0.1]);
  expect(await place(2)).toEqual([0.9, 0.9]);
  // Start over takes it off the photo: one undo.
  await options(page).getByRole('button', { name: 'Start over' }).click();
  await expect.poll(() => tools(page)).toEqual(['layer:transform']);
  expect(await place(0)).toEqual([0, 0]);
});
