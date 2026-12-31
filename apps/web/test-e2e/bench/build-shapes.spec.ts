import { spot } from '../design/pen';
import { addLayer, call } from '../engine/agent';
import {
  expect,
  notBusy,
  openWithPicker,
  settle,
  stubPaper,
  test,
} from '../fixtures';
import { largeScene } from '../screens/add-sheet';
import type { XY } from '../selection/area-draw';
import { share, traced } from './traced';

/*
 * The shape builder on 24 MP with 20 circles that overlap
 * (docs/build/items/S-52.md): how long their parts take and hold the window,
 * how long a part takes to light under a drag, and what it is joined by.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/build-shapes --project=bench
 */

const SIZE: XY = [6000, 4000];

test('20 shapes that overlap, on 24 MP', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await stubPaper(page);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await notBusy(page, {
    timeout: 120_000,
  });
  for (let i = 0; i < 20; i++) {
    await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      fill: i % 2 ? '#cc3344' : '#3355cc',
      placement: {
        x: 0.1 + (i % 5) * 0.12,
        y: 0.05 + Math.floor(i / 5) * 0.18,
        width: 0.2,
        height: 0.3,
        rotation: 0,
      },
    });
  }
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await settle(page);

  const parts = page.locator('[data-parts]');
  const work = await traced(browser, page, async () => {
    await page.keyboard.press('Shift+B');
    const begun = Date.now();
    await expect(parts).toBeAttached({ timeout: 30_000 });
    console.log(
      `S-52 parts: ${await parts.getAttribute('data-parts')} in ${Date.now() - begun} ms`,
    );
  });
  const most = (tasks: { took: number }[]) =>
    Math.max(...tasks.map(({ took }) => took)).toFixed(0);
  console.log(`S-52 parts: the window held at most ${most(work.tasks)} ms`);

  // Across all of them, a hundred moves.
  const [from, to] = await Promise.all(
    [
      [800, 800],
      [4300, 3000],
    ].map((at) => spot(page, at as XY, SIZE)),
  );
  await page.mouse.move(...from);
  const drag = await traced(browser, page, async () => {
    await page.mouse.down();
    for (let i = 1; i <= 100; i++) {
      await page.mouse.move(
        from[0] + ((to[0] - from[0]) * i) / 100,
        from[1] + ((to[1] - from[1]) * i) / 100,
      );
    }
  });
  const found = (
    await page.locator('[data-lit]').getAttribute('data-lit')
  )?.split(' ').length;
  // What the window did from each move to the next.
  const took = drag.moves
    .map((move, i) =>
      drag.tasks
        .filter(
          ({ at }) => at >= move && at < (drag.moves[i + 1] ?? move + 100),
        )
        .reduce((sum, task) => sum + task.took, 0),
    )
    .sort((a, b) => a - b);
  console.log(
    `S-52 drag over ${found} parts: a move takes the window ${share(took, 0.5).toFixed(1)} ms, 95 % within ${share(took, 0.95).toFixed(1)} ms`,
  );
  const joined = await traced(browser, page, async () => {
    const begun = Date.now();
    await page.mouse.up();
    await expect(page.locator('[data-lit]')).toHaveCount(0);
    await expect(page.locator('[data-ink]:not([data-ink="0"])')).toHaveCount(
      0,
      { timeout: 30_000 },
    );
    console.log(`S-52 joined, on the photo in ${Date.now() - begun} ms`);
  });
  console.log(`S-52 joining held the window at most ${most(joined.tasks)} ms`);
});
