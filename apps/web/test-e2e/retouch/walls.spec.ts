import type { Page } from '@playwright/test';
import { share } from '../design/paint-bucket';
import { drag, penOn, press, undo } from '../design/pen';
import { boxAt, drawnNow, pick, withRect } from '../design/three-d';
import { addLayer, call, colorsAt, start } from '../engine/agent';
import { expect, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched, setLine } from './retouch';
import {
  laidAt,
  layOnButton,
  placeOf,
  sidesOf,
  takeWalls,
  wallCorner,
} from './walls';

/*
 * Layers laid on the walls of a photo by a perspective grid
 * (docs/build/items/S-58.md). A new grid of a 1200 by 800 photo has its
 * walls meet at x 600, from y 680 up to 280, and end at x 390 and 810.
 */

const BLUE = '#2040e0';
const SIGN = { fill: BLUE, placement: boxAt(100, 100, 200, 100) };

async function open(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
}
const blueAt = async (page: Page, places: [number, number][]) =>
  (await colorsAt(page, share(places))).map(([r, , b]) => b > 180 && r < 100);
const kinds = async (page: Page) =>
  (await retouched(page)).map(({ kind }) => kind);
const near = (at: readonly number[], to: readonly number[], by = 2) => {
  expect(Math.abs(at[0] - to[0])).toBeLessThan(by);
  expect(Math.abs(at[1] - to[1])).toBeLessThan(by);
};

test('a sign goes onto a wall, along it, and round the corner onto the other', async ({
  page,
}) => {
  await open(page);
  await withRect(page, SIGN);
  const before = await undos(page);
  await takeWalls(page);
  // The grid is only seen until something is done with it.
  expect(await undos(page)).toBe(before);
  await drag(page, [
    [200, 150],
    [400, 300],
    [700, 450],
  ]);
  const first = await sidesOf(page);
  // It goes away to the right, about as large as it was, held by its middle.
  expect(first.left).toBeGreaterThan(first.right + 10);
  expect((first.left + first.right) / 2).toBeGreaterThan(85);
  expect((first.left + first.right) / 2).toBeLessThan(115);
  await drawnNow(page);
  expect(
    await blueAt(page, [
      [700, 450],
      [200, 150],
    ]),
  ).toEqual([true, false]);
  expect(await undos(page)).toBe(before + 1);

  await drag(page, [
    [700, 450],
    [770, 440],
  ]);
  const farther = await sidesOf(page);
  expect(farther.left + farther.right).toBeLessThan(first.left + first.right);

  await drag(page, [
    [770, 440],
    [600, 450],
    [470, 440],
  ]);
  const other = await sidesOf(page);
  expect(other.right).toBeGreaterThan(other.left + 5);
  await drawnNow(page);
  expect(await blueAt(page, [[470, 440]])).toEqual([true]);
  expect(await undos(page)).toBe(before + 3);
  // A rectangle still.
  expect(await kinds(page)).toEqual(['shape']);

  // Off the wall it is flat, and the grid goes with the tool.
  await ui(page).column.locator('[data-off-wall]').click();
  await expect(page.locator('[data-wall-size]')).toHaveCount(0);
  await page.keyboard.press('Shift+V');
  await expect(page.locator('[data-walls]')).toHaveCount(0);
  await undo(page);
  await takeWalls(page);
  expect((await sidesOf(page)).right).toBeCloseTo(other.right, 0);
});

test('the walls are fitted by their corners, the others staying, and kept', async ({
  page,
}) => {
  await open(page);
  await withRect(page, SIGN);
  await takeWalls(page);
  near(await placeOf(page, wallCorner(page, 'foot')), [600, 680]);
  const rightFoot = await placeOf(page, wallCorner(page, 'rightFoot'));
  await drag(page, [
    [...(await placeOf(page, wallCorner(page, 'top')))],
    [600, 200],
  ]);
  near(await placeOf(page, wallCorner(page, 'top')), [600, 200]);
  near(await placeOf(page, wallCorner(page, 'rightFoot')), rightFoot);
  const top = await placeOf(page, wallCorner(page, 'rightTop'));
  await drag(page, [[...top], [1100, 240]]);
  near(await placeOf(page, wallCorner(page, 'rightTop')), [1100, 240]);
  near(await placeOf(page, wallCorner(page, 'top')), [600, 200]);
  // Its foot is under it.
  expect((await placeOf(page, wallCorner(page, 'rightFoot')))[0]).toBeCloseTo(
    1100,
    -1,
  );

  // By the keys, a pixel at a time.
  await wallCorner(page, 'top').focus();
  await page.keyboard.press('Shift+ArrowDown');
  expect((await placeOf(page, wallCorner(page, 'top')))[1]).toBeGreaterThan(
    205,
  );

  // Larger cells leave the walls where they are.
  const foot = await placeOf(page, wallCorner(page, 'leftFoot'));
  await setLine(page, 'Cell size', 80);
  near(await placeOf(page, wallCorner(page, 'leftFoot')), foot);

  // It is there with the tool again.
  const now = await placeOf(page, wallCorner(page, 'rightTop'));
  await page.keyboard.press('Shift+V');
  await takeWalls(page);
  near(await placeOf(page, wallCorner(page, 'rightTop')), now);
  await ui(page).column.locator('[data-grid-reset]').click();
  await expect
    .poll(async () =>
      Math.round((await placeOf(page, wallCorner(page, 'top')))[1]),
    )
    .toBe(280);
});

test('a text, by buttons, corners and keys', async ({ page }) => {
  await open(page);
  const { stepId } = await addLayer(page, 'layer:text', {
    text: 'OPEN',
    color: BLUE,
    position: 'bottom',
    size: 14,
  });
  await pick(page, stepId);
  await takeWalls(page);
  for (const plane of ['left', 'right', 'floor']) {
    await layOnButton(page, plane).click();
    await expect(layOnButton(page, plane)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  await layOnButton(page, 'left').click();
  const small = await laidAt(page);
  await drag(page, [[...small[1]], [small[1][0] + 40, small[1][1] - 40]]);
  const large = await laidAt(page);
  near(large[3], small[3]);
  expect(large[1][0]).toBeGreaterThan(small[1][0] + 10);

  await page.getByRole('button', { name: 'Lay layers on the walls' }).focus();
  await page.keyboard.press('Shift+ArrowLeft');
  expect((await laidAt(page))[3][0]).toBeLessThan(large[3][0] - 5);
  expect(await kinds(page)).toEqual(['text']);

  // One, two or three vanishing points.
  await ui(page).column.locator('[data-grid-points="1"]').click();
  await expect(ui(page).column.locator('[data-lay-on="left"]')).toHaveText(
    'Front wall',
  );
  await layOnButton(page, 'left').click();
  const flat = await sidesOf(page);
  expect(flat.left).toBeCloseTo(flat.right, 0);
  await ui(page).column.locator('[data-grid-points="3"]').click();
  await expect(wallCorner(page, 'leftTop')).toBeVisible();
});

test('with nothing selected a press takes the layer under it', async ({
  page,
}) => {
  await open(page);
  await withRect(page, SIGN);
  await withRect(page, { ...SIGN, placement: boxAt(900, 100, 200, 100) });
  await takeWalls(page);
  await press(page, [200, 150]);
  await drag(page, [
    [200, 150],
    [700, 450],
  ]);
  await drawnNow(page);
  expect(
    await blueAt(page, [
      [200, 150],
      [700, 450],
      [1000, 150],
    ]),
  ).toEqual([false, true, true]);
});

test('a layer of several things goes onto a wall as one, no larger than it was', async ({
  page,
}) => {
  await open(page);
  await withRect(page, SIGN);
  const { layers } = (await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  })) as { layers: { groupId?: string; contains?: unknown[] }[] };
  const board = layers.find(({ contains }) => contains)?.groupId ?? null;
  await addLayer(
    page,
    'layer:shape',
    { ...SIGN, fill: '#f0d020', placement: boxAt(250, 180, 50, 20) },
    board,
  );
  await pick(page, board);
  await takeWalls(page);
  await drag(page, [
    [200, 150],
    [700, 450],
  ]);
  const { left, right } = await sidesOf(page);
  expect(left).toBeGreaterThan(right + 10);
  expect((left + right) / 2).toBeGreaterThan(85);
  expect((left + right) / 2).toBeLessThan(115);
  await drawnNow(page);
  expect(await blueAt(page, [[700, 450]])).toEqual([true]);
  const [, , [x, y]] = await laidAt(page);
  const [[r, g, b]] = await colorsAt(page, share([[x - 8, y - 10]]));
  expect([r > 200, g > 170, b < 90]).toEqual([true, true, true]);
});
