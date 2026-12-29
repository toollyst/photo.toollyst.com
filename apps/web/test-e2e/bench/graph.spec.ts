import { largeScene } from '../add-sheet';
import { onScreen, type XY } from '../area-draw';
import { expect, openWithPicker, settle, test } from '../fixtures';
import { cell, sheet, withGraph } from '../graph';
import { follows } from './follows';
import { tellMoves, traced } from './traced';

/*
 * A sheet of 5,000 rows scrolled and typed in, and a dimension drawn, on
 * 24 MP (docs/build/items/S-59.md): how long the window is held.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/graph --project=bench
 */

const SIZE: XY = [6000, 4000];
const longest = ({ tasks }: Awaited<ReturnType<typeof traced>>) =>
  Math.max(0, ...tasks.map(({ ran }) => ran)).toFixed(1);

test('5,000 rows', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await settle(page);
  const rows = Array.from(
    { length: 5000 },
    (_, i) => `r${i}\t${i % 97}\t${(i * 7) % 89}\t${(i * 13) % 71}`,
  );
  await withGraph(page, {
    graph: 'line',
    data: `\tA\tB\tC\n${rows.join('\n')}`,
  });
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });
  const scrolled = await traced(browser, page, async () => {
    for (let i = 1; i <= 40; i++) {
      await sheet(page).evaluate((own, i) => {
        own.scrollTop = (own.scrollHeight * i) / 40;
      }, i);
      await page.waitForTimeout(16);
    }
  });
  console.log(`S-59 5,000 rows scrolled: longest task ${longest(scrolled)} ms`);
  await cell(page, 4990, 0).click();
  const typed = await traced(browser, page, async () => {
    for (const key of '123456789') {
      await page.keyboard.press(key);
      await page.waitForTimeout(120);
    }
  });
  console.log(`S-59 5,000 rows typed in: longest task ${longest(typed)} ms`);
  const start = Date.now();
  await cell(page, 4991, 0).fill('5');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });
  console.log(`S-59 5,000 rows: whole again in ${Date.now() - start} ms`);
});

test('a dimension', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });
  await settle(page);
  await page.keyboard.press('Shift+D');
  const from = await onScreen(page, SIZE, [2000, 2000]);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 200, from[1], { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('[data-line-end]')).toHaveCount(2);
  const way = (count: number, off = 0): XY[] =>
    Array.from({ length: count }, (_, i) => [
      from[0] + 200 + off + i + 1,
      from[1] + Math.sin((off + i) / 8) * 30,
    ]);
  await page.mouse.move(from[0] + 200, from[1]);
  await page.mouse.down();
  tellMoves(
    'S-59 a dimension’s end, 24 MP',
    await traced(browser, page, async () => {
      for (const place of way(60)) {
        await page.mouse.move(...place);
        await page.waitForTimeout(16);
      }
    }),
    { budget: false },
  );
  await page.waitForTimeout(500);
  const late = (await follows(page, way(20, 60))).sort((a, b) => a - b);
  console.log(
    `S-59 a dimension’s end: the picture after a move: median ${late[late.length >> 1]?.toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms, of ${late.length}`,
  );
  await page.mouse.up();
});
