import { largeScene } from '../add-sheet';
import { onScreen, type XY } from '../area-draw';
import { expect, openWithPicker, settle, test } from '../fixtures';
import { withPath } from '../pen';
import { follows } from './follows';
import { tellMoves, traced } from './traced';

/*
 * A line of 100 points made wider on 24 MP (docs/build/items/S-53.md): what
 * each move costs the window, and how long until the picture has followed.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/line-width --project=bench
 */

const SIZE: XY = [6000, 4000];

/** A wave of 100 smooth points, across nearly all of the photo. */
const wave = () => {
  const at = (i: number) => ({
    x: i / 99,
    y: 0.5 + 0.45 * Math.sin((i / 99) * 20 * Math.PI),
  });
  return [
    {
      closed: false,
      points: Array.from({ length: 100 }, (_, i) => ({
        ...at(i),
        in: at(i - 0.3),
        out: at(i + 0.3),
      })),
    },
  ];
};

test('a line of 100 points made wider on 24 MP', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });
  await settle(page);
  await withPath(page, {
    path: wave(),
    placement: { x: 0.05, y: 0.2, width: 0.9, height: 0.6, rotation: 0 },
    fill: 'transparent',
    stroke: '#cc3344',
    strokeWidth: 2,
  });
  await page.keyboard.press('Shift+T');
  await expect(page.locator('[data-width-line]')).toBeAttached();
  await settle(page);
  // Its middle, where it crosses the photo's.
  const from = await onScreen(page, SIZE, [3000, 2000]);
  const way = (count: number, off = 0): XY[] =>
    Array.from({ length: count }, (_, i) => [
      // A quarter of a pixel each: five times as wide is as wide as it goes.
      from[0] + (off + i + 1) / 4,
      from[1],
    ]);
  await page.mouse.move(...from);
  await page.mouse.down();
  tellMoves(
    'S-53 a line of 100 points made wider, 24 MP',
    await traced(browser, page, async () => {
      for (const place of way(60)) {
        await page.mouse.move(...place);
        await page.waitForTimeout(16);
      }
    }),
    // The line's edges are to follow within 45 ms.
    { budget: false },
  );
  await page.waitForTimeout(500);
  const late = (await follows(page, way(20, 60))).sort((a, b) => a - b);
  console.log(
    `S-53 the picture after a move: median ${late[late.length >> 1]?.toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms, of ${late.length}`,
  );
  await page.mouse.up();
});
