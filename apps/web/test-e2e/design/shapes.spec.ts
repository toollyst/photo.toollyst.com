import type { Page } from '@playwright/test';

import { colorsAt, start } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { rested, undos } from '../masks/mask';
import { retouched, setLine } from '../retouch/retouch';
import { blank, onScreen, type XY } from '../selection/area-draw';

/* Shapes drawn by a drag (docs/build/items/N-15.md). */

const SIZE: XY = [600, 400];
type Placed = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};

async function open(page: Page) {
  await start(page);
  await blank(page, ...SIZE, '#101010');
  await settle(page);
  await page.keyboard.press('u');
  await expect(stage(page)).toBeVisible();
}
const stage = (page: Page) => page.getByLabel('Draw shapes on the photo');
const kind = (page: Page, shape: string) =>
  ui(page).column.locator(`[data-shape="${shape}"]`);

async function drag(page: Page, from: XY, to: XY, hold = false) {
  await page.mouse.move(...(await onScreen(page, SIZE, from)));
  await page.mouse.down();
  await page.mouse.move(...(await onScreen(page, SIZE, to)), { steps: 8 });
  if (!hold) await page.mouse.up();
}

/** The box of the last shape, in the photo's pixels. */
async function last(page: Page) {
  await rested(page);
  const step = (await retouched(page)).findLast(({ kind }) => kind === 'shape');
  if (!step) throw new Error('no shape');
  const { x, y, width, height, rotation } = step.values.placement as Placed;
  const [w, h] = SIZE;
  return {
    values: step.values,
    box: [x * w, y * h, (x + width) * w, (y + height) * h],
    long: width * w,
    middle: [(x + width / 2) * w, (y + height / 2) * h],
    rotation,
  };
}
/** Within a screen pixel of where the hand was. */
const expectNear = (got: readonly number[], wanted: readonly number[]) =>
  got.forEach((at, i) => {
    expect(Math.abs(at - wanted[i]), `${got} for ${wanted}`).toBeLessThan(1.2);
  });

test('a rectangle is where it was dragged, one undo each; ⇧ makes a square, ⌥ goes from its middle', async ({
  page,
}) => {
  await open(page);
  const before = await undos(page);
  await drag(page, [150, 100], [350, 220], true);
  // Seen as it will be while it is dragged.
  await expect(page.locator('[data-ink] path')).toHaveCount(1);
  await page.mouse.up();
  expectNear((await last(page)).box, [150, 100, 350, 220]);
  expect(await undos(page)).toBe(before + 1);
  await expect(page.locator('[data-ink]')).toHaveCount(0);
  expect((await colorsAt(page, [[0.4, 0.4]]))[0]).toEqual([255, 255, 255]);

  await page.keyboard.down('Shift');
  await drag(page, [400, 50], [460, 170]);
  await page.keyboard.up('Shift');
  expectNear((await last(page)).box, [400, 50, 520, 170]);
  await page.keyboard.down('Alt');
  await drag(page, [100, 300], [150, 340]);
  await page.keyboard.up('Alt');
  expectNear((await last(page)).box, [50, 260, 150, 340]);
  // The tool is still in hand.
  await expect(stage(page)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await rested(page);
  expect(await undos(page)).toBe(before + 2);
});

test('a line and an arrow lie from one end to the other, ⇧ to an eighth of a turn', async ({
  page,
}) => {
  await open(page);
  await kind(page, 'line').click();
  await drag(page, [100, 100], [300, 300]);
  const line = await last(page);
  expect(line.values).toMatchObject({ shape: 'line', stroke: '#ffffff' });
  expect(line.rotation).toBeCloseTo(45, 0);
  expectNear(line.middle, [200, 200]);
  expect(Math.abs(line.long - Math.hypot(200, 200))).toBeLessThan(2);
  await kind(page, 'arrow').click();
  await page.keyboard.down('Shift');
  await drag(page, [500, 200], [350, 215]);
  await page.keyboard.up('Shift');
  const arrow = await last(page);
  expect(Math.abs(arrow.rotation)).toBeCloseTo(180, 3);
  expect(Math.abs(arrow.middle[1] - 200)).toBeLessThan(1.2);
});

test('sides, points, roundness and a line around are what is drawn; a press draws one as large as the last', async ({
  page,
}) => {
  await open(page);
  await kind(page, 'polygon').click();
  await setLine(page, 'Sides', 3);
  await setLine(page, 'Round corners', 10);
  await drag(page, [100, 100], [200, 180]);
  expect((await last(page)).values).toMatchObject({
    shape: 'polygon',
    points: 3,
    radius: 10,
  });
  await kind(page, 'star').click();
  await setLine(page, 'Points', 8);
  await setLine(page, 'Star depth', 30);
  await ui(page)
    .column.getByRole('button', { name: 'Line', exact: true })
    .last()
    .click();
  await setLine(page, 'Stroke width', 8);
  await page.mouse.click(...(await onScreen(page, SIZE, [400, 200])));
  const star = await last(page);
  expect(star.values).toMatchObject({
    shape: 'star',
    points: 8,
    depth: 30,
    strokeWidth: 2,
  });
  expectNear(star.box, [350, 160, 450, 240]);
  // It lands on the middle of the photo; with ⌘ it doesn't.
  await kind(page, 'rect').click();
  await drag(page, [20, 20], [303, 60], true);
  await page.mouse.up();
  expect((await last(page)).box[2]).toBeCloseTo(300, 1);
});

test('with the keyboard alone: taken, a kind picked, drawn between two crosses', async ({
  page,
}) => {
  await open(page);
  await kind(page, 'ellipse').focus();
  await page.keyboard.press('Enter');
  await stage(page).focus();
  // The cross is put there, and pressed.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Enter');
  const { values, box } = await last(page);
  expect(values).toMatchObject({ shape: 'ellipse' });
  expect(box[2] - box[0]).toBeGreaterThan(20);
});
