import type { Page } from '@playwright/test';
import { expect, test, ui } from '../fixtures';
import {
  drawn,
  openPixels,
  type Rgb,
  retouched,
  setLine,
  shownAt,
  stroke,
} from '../retouch/retouch';
import type { XY } from '../selection/area-draw';
import { apart, keepPicture } from '../selection/area-work';
import { selectArea } from '../selection/selection';

/* A pattern painted by hand (docs/build/items/N-24.md), Photoshop's Pattern Stamp. */

const SIZE: XY = [900, 600];
const gray = (): Rgb => [150, 150, 150];
const column = (page: Page) => ui(page).column;

async function start(page: Page) {
  await openPixels(page, SIZE, gray, 'gray.png');
  await page.keyboard.press('b');
  await column(page).locator('[data-group-tool="pattern-brush"]').click();
  // Squares 30 px wide, a repeat of 60.
  await column(page).locator('[data-pattern="checker"]').click();
  await setLine(page, 'Pattern size', 10);
  await setLine(page, 'Brush size', 120);
}
const painted = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'shape');
/** Everywhere in a row of the picture, 15 px apart. */
const row = (from: number, to: number, y: number): XY[] =>
  Array.from({ length: Math.floor((to - from) / 15) }, (_, i) => [
    from + i * 15,
    y,
  ]);
const near = (a: readonly number[][], b: readonly number[][]) =>
  a.filter((color, i) => color.every((v, c) => Math.abs(v - b[i][c]) <= 40))
    .length / a.length;

test('strokes apart meet in one pattern, seen as it is under the hand, each one undo', async ({
  page,
}) => {
  await start(page);
  const places = [...row(160, 740, 205), ...row(160, 740, 235)];
  await stroke(
    page,
    SIZE,
    [
      [100, 220],
      [800, 220],
    ],
    { hold: true },
  );
  const live = await shownAt(page, SIZE, places);
  await page.mouse.up();
  await page.mouse.move(2, 2);
  await drawn(page);
  const after = await shownAt(page, SIZE, places);
  expect(near(live, after)).toBeGreaterThan(0.95);
  // Black squares, and the photo between them.
  const black = after.filter(([r]) => r < 40).length;
  const clear = after.filter(([r]) => Math.abs(r - 150) < 12).length;
  expect(black / after.length).toBeGreaterThan(0.4);
  expect(clear / after.length).toBeGreaterThan(0.4);

  // Half over the first and past it: nothing of the first changes.
  await keepPicture(page, 'one');
  await stroke(page, SIZE, [
    [200, 290],
    [700, 290],
  ]);
  await drawn(page);
  await keepPicture(page, 'two');
  const { box, count } = await apart(page, 'one', 'two');
  expect(count).toBeGreaterThan(5000);
  expect(box?.[1]).toBeGreaterThanOrEqual(278);
  const [layer, ...more] = await painted(page);
  expect(more).toHaveLength(0);
  expect(layer.values.maskStrokes).toHaveLength(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await painted(page))[0].values.maskStrokes)
    .toHaveLength(1);
});

test('what is painted already is made another pattern, color and size; the next strokes go on with it', async ({
  page,
}) => {
  await start(page);
  await expect(
    column(page).locator('[data-pattern-scope="this"]'),
  ).toBeDisabled();
  await stroke(page, SIZE, [
    [100, 220],
    [800, 220],
  ]);
  await drawn(page);
  await column(page).locator('[data-pattern-scope="this"]').click();
  await column(page).locator('[data-pattern="stripes"]').click();
  await setLine(page, 'Pattern size', 20);
  await expect
    .poll(async () => (await painted(page))[0].values)
    .toMatchObject({ fillPattern: 'stripes', fillPatternSize: 20 });
  await stroke(page, SIZE, [
    [100, 420],
    [800, 420],
  ]);
  await drawn(page);
  expect(await painted(page)).toHaveLength(1);
  // Of the next strokes alone, another is a layer of its own.
  await column(page).locator('[data-pattern-scope="next"]').click();
  await column(page).locator('[data-pattern="dots"]').click();
  expect((await painted(page))[0].values.fillPattern).toBe('stripes');
  await stroke(page, SIZE, [
    [100, 520],
    [800, 520],
  ]);
  await drawn(page);
  expect((await painted(page)).map(({ values }) => values.fillPattern)).toEqual(
    ['stripes', 'dots'],
  );
});

test('begun anew, a repeat begins under the hand', async ({ page }) => {
  await start(page);
  await column(page).locator('[data-pattern-aligned]').click();
  // The four squares round where it began: two across from each other are black.
  const round = ([x, y]: XY): XY[] => [
    [x + 15, y + 15],
    [x - 15, y + 15],
    [x - 15, y - 15],
    [x + 15, y - 15],
  ];
  const starts: XY[] = [
    [217, 133],
    [481, 402],
  ];
  const seen: number[][] = [];
  for (const at of starts) {
    await stroke(page, SIZE, [at, [at[0] + 90, at[1]]], { hold: true });
    const live = await shownAt(page, SIZE, round(at));
    await page.mouse.up();
    await page.mouse.move(2, 2);
    await drawn(page);
    const after = await shownAt(page, SIZE, round(at));
    expect(near(live, after)).toBe(1);
    seen.push(after.map(([r]) => (r < 75 ? 1 : 0)));
  }
  expect(seen[0]).toEqual(seen[1]);
  expect(seen[0][0]).toBe(seen[0][2]);
  expect(seen[0][0]).not.toBe(seen[0][1]);
  expect(await painted(page)).toHaveLength(2);
});

test('only what is selected is painted, and X takes it back to the pixel', async ({
  page,
}) => {
  await start(page);
  await keepPicture(page, 'before');
  await page.keyboard.press('x');
  await stroke(page, SIZE, [
    [100, 220],
    [800, 220],
  ]);
  await expect(page.getByText('No pattern to take back')).toBeVisible();
  await page.keyboard.press('x');
  await selectArea(page, { kind: 'rect', xy: [0.5, 0, 0.5, 1] });
  await stroke(page, SIZE, [
    [100, 220],
    [800, 220],
  ]);
  await expect.poll(async () => (await painted(page)).length).toBe(1);
  await drawn(page);
  await keepPicture(page, 'after');
  const seen = await apart(page, 'before', 'after', [450, 0, 900, 600]);
  expect(seen.count).toBeGreaterThan(5000);
  expect(seen.outside).toBe(0);

  await page.keyboard.press('x');
  await setLine(page, 'Brush size', 200);
  await stroke(page, SIZE, [
    [60, 220],
    [840, 220],
  ]);
  await drawn(page);
  await keepPicture(page, 'back');
  expect((await apart(page, 'before', 'back')).count).toBe(0);
});
