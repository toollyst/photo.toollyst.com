import type { Page } from '@playwright/test';

import { spot, undo } from '../design/pen';
import { addLayer, call } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import {
  blended,
  expectShown,
  FIRST,
  gather,
  handle,
  handleAt,
  opened,
  SECOND,
  stepsAt,
} from './blend-pace';

/* How the steps of a blend gather at its ends, by hand (docs/build/items/N-06.md). */

const EVEN = [300, 400, 500, 600, 700, 800, 900];
const xs = async (page: Page, ids: readonly string[]) =>
  (await stepsAt(page, ids)).map(({ x }) => x);
const gapsOf = (all: readonly number[]) => {
  const whole = [FIRST[0], ...all, SECOND[0]];
  return whole.slice(1).map((at, i) => at - whole[i]);
};
const way = (page: Page, name: string) =>
  ui(page).column.locator(`[data-way="${name}"]`);

test('a handle taken to an end gathers the steps there as it goes, one undo, and Escape puts it back', async ({
  page,
}) => {
  await opened(page);
  const { steps } = await blended(page);
  expect(await xs(page, steps)).toEqual(EVEN);
  await expectShown(page);
  // A third of the way from either end, on either side of the way.
  const [first, second] = [
    await handleAt(page, 'start'),
    await handleAt(page, 'end'),
  ];
  const [from] = await spot(page, FIRST);
  const [to, level] = await spot(page, SECOND);
  expect(first.x).toBeCloseTo(from + (to - from) / 3, -0.5);
  expect(second.x).toBeCloseTo(to - (to - from) / 3, -0.5);
  expect(Math.sign(first.y - level)).toBe(-Math.sign(second.y - level));

  const before = await undos(page);
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move((first.x + from) / 2, first.y, { steps: 4 });
  // While it is held.
  await expect
    .poll(async () => gapsOf(await xs(page, steps))[0])
    .toBeLessThan(80);
  await page.mouse.move(from, first.y + 6, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => gapsOf(await xs(page, steps))[0])
    .toBeLessThan(25);
  const gaps = gapsOf(await xs(page, steps));
  expect(gaps[7]).toBeGreaterThan(105);
  expect(await undos(page)).toBe(before + 1);
  const gathered = await xs(page, steps);

  const now = await handleAt(page, 'end');
  await page.mouse.move(now.x, now.y);
  await page.mouse.down();
  await page.mouse.move(to, now.y, { steps: 5 });
  await expect.poll(() => xs(page, steps)).not.toEqual(gathered);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(() => xs(page, steps)).toEqual(gathered);
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await expect.poll(() => xs(page, steps)).toEqual(EVEN);
});

test('by the keys, at once and by a number; places, shapes and colors alike or each alone', async ({
  page,
}) => {
  await opened(page);
  const { to, steps } = await blended(page);
  await call(page, 'set_values', {
    photoId: null,
    stepId: to,
    values: {
      placement: {
        x: 940 / 1200,
        y: 340 / 800,
        width: 120 / 1200,
        height: 120 / 800,
        rotation: 0,
      },
    },
    props: null,
  });
  await expectShown(page);
  await handle(page, 'start').focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await xs(page, steps))[0]).toBeLessThan(290);

  await gather(page, 'even').click();
  await expect.poll(() => xs(page, steps)).toEqual(EVEN);
  await expect(gather(page, 'even')).toHaveAttribute('aria-pressed', 'true');
  const even = await stepsAt(page, steps);

  // Both ends alike: the same from either side.
  await gather(page, 'both').click();
  await expect
    .poll(async () => gapsOf(await xs(page, steps))[0])
    .toBeLessThan(60);
  const gaps = gapsOf(await xs(page, steps));
  for (const i of [0, 1, 2, 3]) {
    expect(Math.abs(gaps[i] - gaps[7 - i])).toBeLessThanOrEqual(1);
  }
  await gather(page, 'even').click();

  // Colors alone: nothing else goes.
  await way(page, 'color').click();
  await gather(page, 'first').click();
  await expect
    .poll(async () => (await stepsAt(page, steps))[0].red)
    .toBeLessThan(even[0].red);
  const colored = await stepsAt(page, steps);
  expect(colored.map(({ red: _, ...rest }) => rest)).toEqual(
    even.map(({ red: _, ...rest }) => rest),
  );
  // Then their shape alone, by a number.
  await way(page, 'shape').click();
  const field = ui(page).column.getByRole('spinbutton', {
    name: 'At the second',
  });
  await field.fill('100');
  await field.press('Enter');
  await expect
    .poll(async () => (await stepsAt(page, steps))[6].width)
    .toBeGreaterThan(even[6].width);
  const shaped = await stepsAt(page, steps);
  expect(shaped.map(({ red, x }) => [red, x])).toEqual(
    colored.map(({ red, x }) => [red, x]),
  );

  // Gaps to be seen, not middles.
  await way(page, 'shape').click();
  await gather(page, 'even').click();
  await ui(page)
    .column.getByRole('switch', { name: 'Even gaps, whatever their size' })
    .click();
  await expect.poll(() => xs(page, steps)).not.toEqual(EVEN);
  const all = [
    { x: FIRST[0], width: 40 },
    ...(await stepsAt(page, steps)),
    { x: SECOND[0], width: 120 },
  ];
  const seen = all
    .slice(1)
    .map((step, i) => step.x - all[i].x - (step.width + all[i].width) / 2);
  expect(Math.max(...seen) - Math.min(...seen)).toBeLessThanOrEqual(3);
});

test('along a line the handles go by it, and stay with the blend told from the other end', async ({
  page,
}) => {
  await opened(page);
  // Down from the first corner, then across.
  const { stepId } = await addLayer(page, 'layer:path', {
    path: [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 1 },
          { x: 1, y: 1 },
        ],
      },
    ],
    placement: {
      x: 200 / 1200,
      y: 200 / 800,
      width: 400 / 1200,
      height: 400 / 800,
      rotation: 0,
    },
  });
  const { steps } = await blended(page, 3, { spine: String(stepId) });
  await expectShown(page);
  expect((await stepsAt(page, steps)).map(({ x, y }) => [x, y])).toEqual([
    [200, 400],
    [200, 600],
    [400, 600],
  ]);
  const from = await handleAt(page, 'end');
  const [x, y] = await spot(page, [600, 600]);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(x + 40, from.y + (y - from.y) / 2, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await stepsAt(page, steps))[2].x)
    .toBeGreaterThan(480);
  const last = (await stepsAt(page, steps)).map(({ x, y }) => [x, y]);
  expect(last[2][1]).toBe(600);
  const start_ = await handleAt(page, 'start');
  const end = await handleAt(page, 'end');
  await ui(page).column.locator('[data-blend="reverse"]').click();
  await expect
    .poll(async () => (await stepsAt(page, steps)).map(({ x, y }) => [x, y]))
    .not.toEqual(last);
  // What was gathered at the second is, though it is the way's first now.
  expect((await stepsAt(page, steps))[0].y).toBeLessThan(320);
  expect(await handleAt(page, 'start')).not.toEqual(start_);
  expect(await handleAt(page, 'end')).not.toEqual(end);
});
