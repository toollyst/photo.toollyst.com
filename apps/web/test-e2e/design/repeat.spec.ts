import type { Page } from '@playwright/test';

import { addLayer, call, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';
import { rgb, share } from './paint-bucket';
import { penOn, spot, undo } from './pen';

/*
 * What is on a layer drawn again around a circle, in a grid or mirrored,
 * set on the photo (docs/build/items/S-56.md).
 */

const [RED, BARE] = ['#e02020', '#8899aa'];

/** A red box 200–300 by 200–300 px, selected. */
async function withBox(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: RED,
    strokeWidth: 0,
    placement: {
      x: 200 / 1200,
      y: 200 / 800,
      width: 100 / 1200,
      height: 100 / 800,
      rotation: 0,
    },
  });
  await call(page, 'select', { photoId: null, id: String(stepId), same: null });
  await settle(page);
}

const repeat = async (page: Page) =>
  (await retouched(page)).find(({ kind }) => kind === 'repeat')?.values ?? {};
const way = (page: Page, name: string) =>
  ui(page).column.locator(`[data-way="${name}"]`);

/** Pulls what is at a place of the photo's pixels by so many of them. */
async function pull(page: Page, at: [number, number], by: [number, number]) {
  const [x, y] = await spot(page, at);
  const [tx, ty] = await spot(page, [at[0] + by[0], at[1] + by[1]]);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(tx, ty, { steps: 6 });
  await page.mouse.up();
}

test('a grid: the next copy pulled, every one goes as far, in one undo', async ({
  page,
}) => {
  await withBox(page);
  await ui(page).column.locator('[data-feature="repeat-layer"]').click();
  await expect(way(page, 'radial')).toHaveAttribute('aria-pressed', 'true');
  await way(page, 'grid').click();
  // 2 % of the shorter side between: the next one's middle at 366.
  const at = share([
    [366, 250],
    [308, 250],
    [250, 366],
    [482, 482],
  ]);
  await expect
    .poll(() => colorsAt(page, at))
    .toEqual([RED, BARE, RED, RED].map(rgb));
  const before = await undos(page);
  await pull(page, [366, 250], [84, 40]);
  await expect.poll(async () => (await repeat(page)).gapX).toBeCloseTo(12.5, 0);
  expect((await repeat(page)).gapY).toBe(2);
  expect(await undos(page)).toBe(before + 1);
  // One column and one row: nothing to pull.
  await expect(ui(page).stage.locator('[data-grip]')).toHaveCount(2);
  await undo(page);
  await expect.poll(async () => (await repeat(page)).gapX ?? 2).toBe(2);
});

test('mirrored in a line dragged and turned on the photo, and around a circle by its middle', async ({
  page,
}) => {
  await withBox(page);
  await ui(page).column.locator('[data-feature="repeat-layer"]').click();
  await way(page, 'mirror').click();
  // The line at 310: the box again from 320 to 420.
  await expect
    .poll(() =>
      colorsAt(
        page,
        share([
          [370, 250],
          [310, 250],
        ]),
      ),
    )
    .toEqual([RED, BARE].map(rgb));
  await pull(page, [310, 250], [100, 0]);
  await expect
    .poll(() =>
      colorsAt(
        page,
        share([
          [370, 250],
          [570, 250],
        ]),
      ),
    )
    .toEqual([BARE, RED].map(rgb));
  // Turned a quarter: it lies across, and the box is again below it.
  const grip = page.getByRole('slider', { name: 'Mirror line: turn' }).first();
  await grip.focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await repeat(page)).axis).toBe(0);

  await way(page, 'radial').click();
  // Its middle under the box: the copy across from it straight below.
  await expect
    .poll(() => colorsAt(page, share([[250, 530]])))
    .toEqual([rgb(RED)]);
  const { x, y } = (await repeat(page)) as { x: number; y: number };
  await pull(page, [x * 12, y * 8], [150, 0]);
  await expect
    .poll(async () => (await repeat(page)).x as number)
    .toBeCloseTo(x + 12.5, 0);
});
