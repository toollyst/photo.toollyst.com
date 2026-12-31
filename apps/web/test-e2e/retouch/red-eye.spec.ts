import type { Page } from '@playwright/test';
import { call } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { onScreen, type XY } from '../selection/area-draw';
import { CAT, openEyes, PUPIL, SCARF, SIZE } from './red-eyes';
import { retouched, setLine, shownAt } from './retouch';

/*
 * The red eye tool (docs/build/items/S-32.md): a press on or beside a pupil
 * turns it dark, one layer for all of them, the eyes of the faces found by
 * one press; what else is red stays.
 */

const EYES: XY[] = [
  [216, 204],
  [324, 204],
];

async function take(page: Page) {
  await page.keyboard.press('j');
  await ui(page).column.locator('[data-group-tool="red-eye"]').click();
  await settle(page);
}

const layers = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'red-eye');
const marks = async (page: Page) =>
  (await layers(page)).map(({ values }) => (values.eyes as unknown[]).length);

/** In a pupil, off its middle, where no ring is drawn. */
const inside = ([x, y]: XY): XY => [x + 2, y + 2];

const press = async (page: Page, at: XY) => {
  const [x, y] = await onScreen(page, SIZE, at);
  await page.mouse.click(x, y);
};

const isDark = ([r, g, b]: readonly number[]) =>
  Math.max(r, g, b) < 60 && r - Math.max(g, b) < 15;

test('a press beside a pupil turns it dark, another goes on the same layer, each one undo; red clothes stay', async ({
  page,
}) => {
  await openEyes(page, EYES);
  await take(page);
  const before = await undos(page);
  const [scarf] = await shownAt(page, SIZE, [SCARF]);
  await press(page, [EYES[0][0] + PUPIL, EYES[0][1] - 5]);
  await expect(page.locator('[data-eye-mark]')).toHaveCount(1);
  await settle(page);
  const [first, other] = await shownAt(page, SIZE, EYES.map(inside));
  // The result shows while the tool is in hand.
  expect(isDark(first), `${first}`).toBe(true);
  expect(other[0]).toBeGreaterThan(150);

  await press(page, EYES[1]);
  await expect.poll(() => marks(page)).toEqual([2]);
  expect(await undos(page)).toBe(before + 2);
  await settle(page);
  const [now, red] = await shownAt(page, SIZE, [inside(EYES[1]), SCARF]);
  expect(isDark(now), `${now}`).toBe(true);
  expect(red).toEqual(scarf);
  await expect(ui(page).column.locator('[data-eyes-said]')).toHaveText(
    '2 eyes fixed',
  );

  // Where there is no red nothing is marked, and it says so.
  await press(page, SCARF);
  await expect(page.getByText('No red was found there')).toBeVisible();
  expect(await marks(page)).toEqual([2]);

  // One is taken off by its ring and a key, the layer goes with the last.
  await page.locator('[data-eye-mark="0"]').click();
  await page.keyboard.press('Delete');
  await expect.poll(() => marks(page)).toEqual([1]);
  await ui(page).column.locator('[data-eyes-off]').click();
  await expect.poll(() => marks(page)).toEqual([]);
});

test('all red eyes of the faces found by one press; how dark they are is set for all', async ({
  page,
}) => {
  await openEyes(page, EYES);
  await take(page);
  const before = await undos(page);
  await ui(page).column.locator('[data-eyes-found]').click();
  await expect.poll(() => marks(page)).toEqual([2]);
  expect(await undos(page)).toBe(before + 1);
  await settle(page);
  const red = async () => (await shownAt(page, SIZE, [inside(EYES[0])]))[0][0];
  // What shows follows the value, not at the very moment it is set.
  const first = await red();
  await setLine(page, 'Darken', 0);
  await expect.poll(red).toBeGreaterThan(first + 5);
  await settle(page);
  const soft = await red();
  await setLine(page, 'Darken', 100);
  await expect.poll(red).toBeLessThan(soft - 15);
  expect(await marks(page)).toEqual([2]);
  // A second press has nothing more to do.
  await ui(page).column.locator('[data-eyes-found]').click();
  await expect(page.getByText('That eye is fixed already')).toBeVisible();
});

test('a cat’s shining eye, by a circle drawn round it, on a layer of its own', async ({
  page,
}) => {
  await openEyes(page, EYES);
  await take(page);
  await press(page, EYES[0]);
  await expect.poll(() => marks(page)).toEqual([1]);
  const { column } = ui(page);
  await column.locator('[data-eyes-of="pet"]').click();
  await expect(column.locator('[data-eyes-found]')).toHaveCount(0);
  const [x, y] = await onScreen(page, SIZE, CAT);
  const [edge] = await onScreen(page, SIZE, [CAT[0] + 20, CAT[1]]);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(edge, y, { steps: 4 });
  await expect(page.locator('[data-eye-drawn]')).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => marks(page)).toEqual([1, 1]);
  await settle(page);
  const [pupil] = await shownAt(page, SIZE, [[CAT[0] + 5, CAT[1] + 5]]);
  expect(Math.max(...pupil)).toBeLessThan(70);
});

test('its layer is gone back to, by the keyboard alone, and shows what it did while it is selected', async ({
  page,
}) => {
  await openEyes(page, EYES);
  const made = await call(page, 'red_eye', { photoId: null });
  expect(made).toMatchObject({ fixed: 2 });
  await call(page, 'select', { photoId: null, id: made.stepId, same: null });
  await settle(page);
  const [shown] = await shownAt(page, SIZE, [inside(EYES[0])]);
  expect(isDark(shown), `${shown}`).toBe(true);
  await ui(page).column.locator('[data-red-eye-again]').click();
  await page.locator('[data-eye-mark="1"]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  await expect.poll(() => marks(page)).toEqual([1]);
});
