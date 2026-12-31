import type { Page } from '@playwright/test';
import { fill } from '../color/develop';
import { call } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import {
  askedFor,
  bytesOf,
  colorsIn,
  drawnNow,
  fields,
  nowOn,
  slowed,
  stageOf,
} from '../photo/compare';
import { toolIds } from '../screens/add-sheet';
import { dragOn, openGroup, put } from '../screens/column';
import {
  brushAt,
  brushOptions,
  historyOf,
  openHistory,
  paintBack,
  said,
  tabOf,
} from './history';

/*
 * The history brush (docs/build/items/S-18.md): a moment of the photo is
 * picked, and where it is painted the photo is as it was, on one layer.
 */

const open = async (page: Page, size?: Parameters<typeof fields>[1]) => {
  await page.goto('/');
  await openWithPicker(page, [await fields(page, size)]);
  await settle(page);
};

const surface = (page: Page) => stageOf(page).getByTestId('brush-handles');

/** Painted over the photo, before it is drawn with it. */
const overlay = (page: Page) =>
  stageOf(page).locator('canvas[data-painted-back], canvas[data-strokes-over]');

/** The colors of the photo as it is at places of it. */
const at = async (page: Page, places: [number, number][]) => {
  await expect(overlay(page)).toHaveCount(0, { timeout: 20_000 });
  await drawnNow(page);
  return colorsIn(nowOn(page), places);
};

/** As large as the brush gets, its edge hard. */
async function hard(page: Page) {
  await brushAt(page, 'Soft edge', 'min');
  await brushAt(page, 'Brush size', 'max');
}

const layers = (page: Page) =>
  toolIds(page).then((ids) => ids.filter((id) => id === 'layer:bitmap').length);

test('paints the photo as it was opened, a stroke an undo, on one layer, and takes some back', async ({
  page,
}) => {
  await open(page);
  // As it was, as the stage draws it.
  await put(page, 'layer:adjust', { exposure: 0 });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await drawnNow(page);
  const places: [number, number][] = [
    [0.3, 0.3],
    [0.3, 0.75],
    [0.85, 0.5],
  ];
  const [was, below, far] = await colorsIn(nowOn(page), places);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 60);
  await drawnNow(page);
  const now = await colorsIn(nowOn(page), places);
  expect(now[0][1]).toBeGreaterThan(was[1] + 30);

  await openHistory(page);
  await paintBack(page, historyOf(page).line('As opened'), 'As opened');
  await expect(surface(page)).toBeVisible();
  await expect(brushOptions(page)).toContainText('As opened');
  await hard(page);

  await dragOn(page, [0.1, 0.3], [0.5, 0.3]);
  const painted = await at(page, places);
  expect(painted).toEqual([was, now[1], now[2]]);
  expect(await layers(page)).toBe(1);
  expect((await said(page))[0]).toBe('History brush');

  // The next goes on the same layer, and is an undo of its own.
  await dragOn(page, [0.1, 0.75], [0.5, 0.75]);
  expect(await at(page, places)).toEqual([was, below, now[2]]);
  expect(await layers(page)).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await at(page, places)).toEqual([was, now[1], now[2]]);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  expect(await at(page, places)).toEqual([was, below, now[2]]);

  // X erases: what was painted there is taken back.
  await surface(page).hover();
  await page.keyboard.press('x');
  await dragOn(page, [0.1, 0.3], [0.5, 0.3]);
  expect(await at(page, places)).toEqual(now.with(1, below));
  expect(await layers(page)).toBe(1);
  // Undone to before the layer, it is painted again and on one layer.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+z');
  expect(await layers(page)).toBe(0);
  await page.keyboard.press('x');
  await dragOn(page, [0.7, 0.5], [0.95, 0.5]);
  expect(await at(page, places)).toEqual([now[0], now[1], far]);
  expect(await layers(page)).toBe(1);
});

test('with the brush as it is first, what it covers is wholly as it was, nothing beside it changes, and it stays as it was seen', async ({
  page,
}) => {
  // The picture painted from comes late: a stroke is seen before it is on the photo.
  await slowed(page, 'bake', 2500);
  await open(page, { width: 1200, height: 800 });
  await put(page, 'layer:adjust', { exposure: 0 });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await drawnNow(page);
  // Down across a stroke from its middle: the brush is 8% of the short side.
  const across = (y: number) =>
    [0, 0.02, 0.036, 0.044, 0.05, 0.07, 0.1].map((off): [number, number] => [
      0.5,
      y + off,
    ]);
  const was = await colorsIn(nowOn(page), across(0.3));
  const wasSoft = await colorsIn(nowOn(page), across(0.7));
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 60);
  await drawnNow(page);
  const now = await colorsIn(nowOn(page), across(0.3));
  const nowSoft = await colorsIn(nowOn(page), across(0.7));
  await openHistory(page);
  await paintBack(page, historyOf(page).line('As opened'), 'As opened');

  // As soft as it is first: seen under the hand, and the same on the photo.
  await dragOn(page, [0.2, 0.7], [0.8, 0.7]);
  await expect(overlay(page)).toHaveAttribute('data-painted-back', '1');
  const seen = (await colorsIn(overlay(page), across(0.7))).map(
    ([r, g, b, alpha], i) =>
      [r, g, b].map(
        (each, c) => (each * alpha + nowSoft[i][c] * (255 - alpha)) / 255,
      ),
  );
  const soft = await at(page, across(0.7));
  expect(soft[0]).toEqual(wasSoft[0]);
  // Red and green: the blue of this photo is another a pixel on.
  soft.forEach(([r, g], i) => {
    expect(Math.abs(r - seen[i][0]), `red ${i}`).toBeLessThanOrEqual(6);
    expect(Math.abs(g - seen[i][1]), `green ${i}`).toBeLessThanOrEqual(6);
  });

  await brushAt(page, 'Soft edge', 'min');
  await dragOn(page, [0.2, 0.3], [0.8, 0.3]);
  expect(await at(page, across(0.3))).toEqual([
    ...was.slice(0, 3),
    ...now.slice(3),
  ]);
  expect(await layers(page)).toBe(1);
});

test('from a snapshot taken before a crop, its shape where it was on the photo; another moment is another layer', async ({
  page,
}) => {
  await open(page);
  // Seen after the crop below in its middle.
  await put(page, 'layer:shape', {
    fill: '#ff0000',
    strokeWidth: 0,
    placement: { x: 0.65, y: 0.65, width: 0.2, height: 0.2, rotation: 0 },
  });
  await openHistory(page);
  await historyOf(page).take.click();
  await page.keyboard.type('Red');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(historyOf(page).now).toHaveText('As opened');
  await put(page, 'layer:crop', {
    area: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await drawnNow(page);
  const middle: [number, number][] = [
    [0.5, 0.5],
    [0.5, 0.15],
  ];
  const now = await colorsIn(nowOn(page), middle);
  await paintBack(page, historyOf(page).chip('Red'), 'Red');
  await hard(page);
  await dragOn(page, [0.35, 0.5], [0.65, 0.5]);
  const [red, above] = await at(page, middle);
  expect(red.slice(0, 3)).toEqual([255, 0, 0]);
  expect(above).toEqual(now[1]);
  expect(await layers(page)).toBe(1);

  // As opened, from the options: over it, on a layer of its own.
  await brushOptions(page)
    .getByRole('button', { name: 'Painted from: Red' })
    .click();
  await page.getByRole('menuitemradio', { name: 'As opened' }).click();
  await dragOn(page, [0.4, 0.5], [0.6, 0.5]);
  expect((await at(page, middle))[0]).toEqual(now[0]);
  expect(await layers(page)).toBe(2);
});

test('shows what is painted under the hand, and what came as it was drawn is one undo', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // Large enough that the picture painted from takes a while to draw.
  await open(page, { width: 4800, height: 3200 });
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 60);
  await drawnNow(page);
  const now = await bytesOf(nowOn(page));
  await tabOf(page, 'layers').click();
  await openHistory(page);
  await paintBack(page, historyOf(page).line('As opened'), 'As opened');
  await hard(page);
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, {
    steps: 5,
  });
  // Under the hand it is the photo as it was, and only there.
  await expect(overlay(page)).toHaveAttribute('data-painted-back', '1');
  const [on, off] = await colorsIn(overlay(page), [
    [0.35, 0.5],
    [0.8, 0.5],
  ]);
  expect(on[3]).toBe(255);
  expect(off[3]).toBe(0);
  await page.mouse.up();
  await dragOn(page, [0.2, 0.85], [0.5, 0.85]);
  // As long as a slow machine takes to draw the picture at its full size.
  await expect(overlay(page)).toHaveCount(0, { timeout: 45_000 });
  await drawnNow(page);
  expect(await layers(page)).toBe(1);
  await page.keyboard.press('ControlOrMeta+z');
  await drawnNow(page);
  expect(await layers(page)).toBe(0);
  expect(await bytesOf(nowOn(page))).toBe(now);
});

test('while its picture is drawn, Undo takes back the strokes that wait, not the edit before them', async ({
  page,
}) => {
  await slowed(page, 'bake', 2500);
  await open(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 60);
  await drawnNow(page);
  const now = await bytesOf(nowOn(page));
  await openHistory(page);
  await paintBack(page, historyOf(page).line('As opened'), 'As opened');
  await expect(surface(page)).toBeVisible();
  await dragOn(page, [0.1, 0.3], [0.5, 0.3]);
  await dragOn(page, [0.1, 0.7], [0.5, 0.7]);
  await expect(overlay(page)).toHaveAttribute('data-painted-back', '2');
  // Not the exposure: what was painted last.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(overlay(page)).toHaveAttribute('data-painted-back', '1');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(overlay(page)).toHaveCount(0);
  // Its picture came, and there is nothing to paint.
  await page.waitForTimeout(3500);
  await drawnNow(page);
  expect(await layers(page)).toBe(0);
  expect(await bytesOf(nowOn(page))).toBe(now);
  await expect(historyOf(page).now).toHaveText('Exposure 0 → 60');
  // Painted now, it is there: drawn once.
  await dragOn(page, [0.1, 0.3], [0.5, 0.3]);
  await expect(overlay(page)).toHaveCount(0);
  await drawnNow(page);
  expect(await layers(page)).toBe(1);
  expect(await askedFor(page)).toBe(1);
});
