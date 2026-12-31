import { pixelPng } from '@photo/test-assets';
import type { Page } from '@playwright/test';
import { addLayer, call, openImage, photos } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import {
  mostApart,
  openPixels,
  type Rgb,
  retouched,
  shownAt,
} from '../retouch/retouch';
import { undo } from './pen';

/*
 * Image trace (docs/build/items/S-57.md): what it would give is seen on the
 * photo as its values change, and Apply puts the very same on it.
 */

const SIZE: [number, number] = [600, 400];
const [WHITE, RED, BLUE]: Rgb[] = [
  [255, 255, 255],
  [224, 32, 32],
  [32, 64, 224],
];

/** A red disc and a blue box on white, their edges soft by a pixel. */
const logoAt = (x: number, y: number): Rgb => {
  const disc = Math.min(1, Math.max(0, 100.5 - Math.hypot(x - 180, y - 200)));
  const box = x >= 380 && x < 520 && y >= 120 && y < 280 ? 1 : 0;
  return WHITE.map((white, c) =>
    Math.round(white + (RED[c] - white) * disc + (BLUE[c] - white) * box),
  ) as Rgb;
};
const [IN_RED, IN_BLUE, IN_WHITE]: [number, number][] = [
  [180, 200],
  [450, 200],
  [330, 50],
];

const column = (page: Page) => ui(page).column;
const said = (page: Page) => column(page).locator('[data-trace-said]');
const button = (page: Page, name: string) =>
  column(page).getByRole('button', { name, exact: true });
const way = (page: Page, which: string) =>
  column(page).locator(`[data-way="${which}"]`);
const value = (page: Page, name: string) =>
  column(page).getByRole('spinbutton', { name, exact: true });
/** The outlines and points it says there are. */
const counted = async (page: Page) =>
  ((await said(page).textContent()) ?? '')
    .replaceAll(',', '')
    .match(/\d+/g)
    ?.map(Number) ?? [];
const paths = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'path');

async function type(page: Page, name: string, to: string) {
  const field = value(page, name);
  await field.fill(to);
  await field.press('Enter');
}

async function openTrace(page: Page) {
  await openPixels(page, SIZE, logoAt);
  await column(page).locator('[data-feature="trace"]').click();
  await expect(said(page)).toContainText('points');
}

test('what is seen is what Apply puts on: a layer of its own, one undo', async ({
  page,
}) => {
  await openTrace(page);
  // Taken for what it is, in as many colors as it has.
  await expect(way(page, 'logo')).toHaveAttribute('aria-pressed', 'true');
  await expect(value(page, 'Colors')).toHaveValue('3');
  // Nothing is on the photo yet.
  expect(await undos(page)).toBe(0);
  expect(await retouched(page)).toEqual([]);

  const [outlines, points] = await counted(page);
  const places = [IN_RED, IN_BLUE, IN_WHITE, [279, 200], [380, 121]] as const;
  const seen = await shownAt(page, SIZE, places as never);
  await button(page, 'Apply').click();
  await expect.poll(() => undos(page)).toBe(1);
  await settle(page);
  const made = await paths(page);
  expect(made.map(({ values }) => values.fill)).toEqual([
    '#ffffff',
    '#e02020',
    '#2040e0',
  ]);
  const loops = made.flatMap(
    ({ values }) => values.path as { points: unknown[] }[],
  );
  expect(loops).toHaveLength(outlines);
  expect(loops.reduce((sum, each) => sum + each.points.length, 0)).toBe(points);
  // A round disc in four points, a box in its four corners.
  expect(points).toBe(12);
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await settle(page);
  expect(
    mostApart(await shownAt(page, SIZE, places as never), seen),
  ).toBeLessThan(3);
  await undo(page);
  await expect.poll(async () => (await paths(page)).length).toBe(0);
});

test('its values change what is seen, the picture shows again while asked for, and leaving puts nothing on', async ({
  page,
}) => {
  await openTrace(page);
  // Two colors: the red and the blue are one between them.
  await type(page, 'Colors', '2');
  const place: [number, number][] = [IN_BLUE];
  await expect
    .poll(async () => mostApart(await shownAt(page, SIZE, place), [BLUE]))
    .toBeGreaterThan(40);
  // The picture itself, and the shapes again.
  await button(page, 'Before').click();
  await expect
    .poll(async () => mostApart(await shownAt(page, SIZE, place), [BLUE]))
    .toBeLessThan(4);
  await button(page, 'Before').click();
  await expect
    .poll(async () => mostApart(await shownAt(page, SIZE, place), [BLUE]))
    .toBeGreaterThan(40);
  // Back to as many as it has.
  await column(page)
    .getByRole('button', { name: 'Reset colors', exact: true })
    .click();
  await expect(value(page, 'Colors')).toHaveValue('3');
  // A drawing: black alone, and no colors to pick.
  await way(page, 'sketch').click();
  await expect(way(page, 'sketch')).toHaveAttribute('aria-pressed', 'true');
  await expect(value(page, 'Colors')).toBeDisabled();
  await expect
    .poll(async () =>
      mostApart(await shownAt(page, SIZE, [IN_RED]), [[0, 0, 0]]),
    )
    .toBeLessThan(4);
  // By the keys: a photo, its detail one more.
  await way(page, 'photo').focus();
  await page.keyboard.press('Enter');
  await expect(way(page, 'photo')).toHaveAttribute('aria-pressed', 'true');
  await column(page)
    .locator('[data-value$="-detail"] [data-slot="slider"] input')
    .press('ArrowRight');
  await expect(value(page, 'Detail')).toHaveValue('51');
  await button(page, 'Back').click();
  await expect
    .poll(async () =>
      mostApart(await shownAt(page, SIZE, [IN_RED, IN_BLUE]), [RED, BLUE]),
    )
    .toBeLessThan(4);
  expect(await undos(page)).toBe(0);
  expect(await retouched(page)).toEqual([]);
});

test('a value changed while a long one is worked out stops it, and the photo can be worked on meanwhile', async ({
  page,
}) => {
  await openPixels(page, SIZE, logoAt);
  // The first is one of a minute.
  const holding = page.evaluate(() =>
    (
      window as unknown as {
        __photoE2E: { holdTrace(ms: number): Promise<void> };
      }
    ).__photoE2E.holdTrace(60_000),
  );
  await column(page).locator('[data-feature="trace"]').click();
  await holding;
  await expect(said(page)).toContainText('…');
  await type(page, 'Detail', '80');
  await expect(said(page)).toContainText('points', { timeout: 10_000 });
  await button(page, 'Apply').click();
  await expect.poll(async () => (await paths(page)).length).toBe(3);
});

test('a picture selected is traced alone', async ({ page }) => {
  await openPixels(page, [900, 600], () => [40, 90, 60]);
  const [{ photoId }] = await photos(page);
  const logo = await openImage(page, {
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: pixelPng(...SIZE, logoAt),
  });
  await call(page, 'show', { what: 'photo', photoId });
  const { stepId } = await addLayer(page, 'layer:image', {
    photos: [logo],
    placement: { x: 0.1, y: 0.1, width: 0.5, height: 0.5, rotation: 0 },
  });
  await call(page, 'select', { photoId: null, id: String(stepId), same: null });
  await settle(page);
  await column(page).locator('[data-feature="trace-picture"]').click();
  await expect(said(page)).toContainText('points');
  await button(page, 'Apply').click();
  await expect.poll(async () => (await paths(page)).length).toBe(3);
  // The wall round it is not in it.
  const fills = (await paths(page)).map(({ values }) => values.fill);
  expect(fills).not.toContain('#285a3c');
});
