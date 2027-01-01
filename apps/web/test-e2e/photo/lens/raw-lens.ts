import { dngWithLens } from '@photo/test-assets/raw-lens';
import type { Page } from '@playwright/test';

import { colorsAt, standInLibRaw, start } from '../../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  type TestFile,
  test,
  ui,
} from '../../fixtures';
import { openGroup } from '../../screens/column';
import { lensFinder, lensProfile } from './lens';
import { noLensfun } from './lens-data-finger';

/*
 * A RAW whose own file tells of its lens (docs/build/items/N-30.md): made
 * straight and even by that, with no list of lenses to be had.
 */

const [WIDTH, HEIGHT] = [600, 400];
const HALF = Math.hypot(WIDTH, HEIGHT) / 2;
/** What the lens does: a barrel, and less light toward the corners. */
const barrel = (r: number) => r * (1 - 0.05 * r * r);
const light = (r: number) => 1 / (1 + 0.6 * r * r);

/** The sensor's picture: even gray but for the lens, with a black line 4 px wide across at 540. */
const SENSOR = Array.from({ length: WIDTH * HEIGHT }, (_, i) => {
  const [x, y] = [i % WIDTH, Math.floor(i / WIDTH)];
  const r = Math.hypot(x + 0.5 - WIDTH / 2, y + 0.5 - HEIGHT / 2) / HALF;
  const value = x >= 538 && x < 542 ? 0 : 0.3 * light(r);
  return new Array<number>(3).fill(Math.round(value * 65535));
}).flat();

export async function pocketPhoto(page: Page): Promise<TestFile> {
  await standInLibRaw(page, WIDTH, HEIGHT, SENSOR);
  return {
    name: 'pocket.dng',
    mimeType: 'image/x-adobe-dng',
    buffer: Buffer.from(
      dngWithLens(
        [
          { id: 3, values: [0.6, 0, 0, 0, 0, 0.5, 0.5] },
          { id: 1, planes: 1, values: [1, -0.05, 0, 0, 0, 0, 0.5, 0.5] },
        ],
        { size: [WIDTH, HEIGHT] },
      ),
    ),
  };
}

/** Where the line's middle is along the middle row, in pixels; 0 for no line. */
export async function lineOf(page: Page): Promise<number> {
  const xs = Array.from({ length: 41 }, (_, i) => 520 + i);
  const colors = await colorsAt(
    page,
    xs.map((x) => [(x + 0.5) / WIDTH, 0.5]),
  );
  const dark = xs.filter((_, i) => colors[i][0] < 110);
  return dark.length ? (dark[0] + dark[dark.length - 1] + 1) / 2 : 0;
}

/** How much darker a corner is than the middle, of 255. */
export async function cornerOf(page: Page) {
  const [middle, corner] = await colorsAt(page, [
    [0.5, 0.5],
    [0.03, 0.05],
  ]);
  return middle[0] - corner[0];
}

/** Where the line comes to, made straight by what the file tells. */
export const STRAIGHT = (() => {
  const read = (540 - WIDTH / 2) / HALF;
  let r = read;
  for (let i = 0; i < 40; i++) r += read - barrel(r);
  return WIDTH / 2 + r * HALF;
})();

/** By hand, on a screen of any size. */
export function rawLensByHand() {
  test('a RAW’s lens is found in its own file, in no list and with no network', async ({
    page,
  }) => {
    await noLensfun(page);
    await start(page);
    await openWithPicker(page, [await pocketPhoto(page)]);
    await expect.poll(() => lineOf(page)).toBeCloseTo(540, 0);
    expect(await cornerOf(page)).toBeGreaterThan(20);
    await openGroup(page, 'Lens');
    await lensProfile(page).click();
    await expect(lensProfile(page)).toBeChecked();
    await expect(lensFinder(page)).toHaveCount(0);
    await expect(
      ui(page).column.getByText(
        'By the lens values in the photo’s own file: distortion, vignetting',
      ),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(Math.abs((await lineOf(page)) - STRAIGHT)).toBeLessThan(1);
    expect(Math.abs(await cornerOf(page))).toBeLessThan(3);
    // Off, it is as the lens drew it.
    await lensProfile(page).click();
    await expect(lensProfile(page)).not.toBeChecked();
    await expect.poll(() => lineOf(page)).toBeCloseTo(540, 0);
  });
}
