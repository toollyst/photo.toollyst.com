import { spaces } from '../design/paint-bucket';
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
 * The paint bucket on 24 MP over a drawing of 100 lines that cross
 * (docs/build/items/S-55.md): how long its spaces take and hold the window,
 * how long one takes to light under the hand, and to be painted.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/paint-bucket --project=bench
 */

const SIZE: XY = [6000, 4000];
const LINES = 100;

test('a drawing of 100 lines, on 24 MP', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await stubPaper(page);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await notBusy(page, {
    timeout: 120_000,
  });
  // Waves one over another, half of them across and half down: as a pencil leaves them, eight points each.
  const path = Array.from({ length: LINES }, (_, i) => {
    const across = i % 2 === 0;
    const at = (Math.floor(i / 2) + 0.5) / (LINES / 2);
    const place = (t: number) => {
      const off = at + 0.012 * Math.sin(t * 9 + i * 1.7);
      return across ? { x: t, y: off } : { x: off, y: t };
    };
    const points = Array.from({ length: 8 }, (_, k) => {
      const t = k / 7;
      const slope = 0.108 * Math.cos(t * 9 + i * 1.7);
      const by = 1 / 21;
      const to = (side: number) => {
        const { x, y } = place(t);
        const [along, off] = [side * by, side * by * slope];
        return across
          ? { x: x + along, y: y + off }
          : { x: x + off, y: y + along };
      };
      return { ...place(t), in: to(-1), out: to(1) };
    });
    return { closed: false, points };
  });
  await addLayer(page, 'layer:path', {
    path,
    fill: 'transparent',
    stroke: '#111111',
    strokeWidth: 0.2,
    placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await settle(page);

  const most = (tasks: { took: number }[]) =>
    Math.max(...tasks.map(({ took }) => took)).toFixed(0);
  const work = await traced(browser, page, async () => {
    await page.keyboard.press('Shift+K');
    const begun = Date.now();
    await expect(spaces(page)).toHaveAttribute('data-bucket', /^\d+$/, {
      timeout: 30_000,
    });
    console.log(
      `S-55 spaces: ${await spaces(page).getAttribute('data-bucket')} in ${Date.now() - begun} ms`,
    );
  });
  console.log(`S-55 spaces: the window held at most ${most(work.tasks)} ms`);

  const [from, to] = await Promise.all(
    [
      [900, 700],
      [4900, 3200],
    ].map((at) => spot(page, at as XY, SIZE)),
  );
  const across = async () => {
    for (let i = 1; i <= 100; i++) {
      await page.mouse.move(
        from[0] + ((to[0] - from[0]) * i) / 100,
        from[1] + ((to[1] - from[1]) * i) / 100,
      );
    }
  };
  const say = (what: string, run: Awaited<ReturnType<typeof traced>>) => {
    const took = run.moves
      .map((move, i) =>
        run.tasks
          .filter(
            ({ at }) => at >= move && at < (run.moves[i + 1] ?? move + 100),
          )
          .reduce((sum, task) => sum + task.took, 0),
      )
      .sort((a, b) => a - b);
    console.log(
      `S-55 ${what}: a move takes the window ${share(took, 0.5).toFixed(1)} ms, 95 % within ${share(took, 0.95).toFixed(1)} ms, held at most ${most(run.tasks)} ms`,
    );
  };
  await page.mouse.move(...from);
  say('lit under the hand', await traced(browser, page, across));

  await page.mouse.move(...from);
  const paint = await traced(browser, page, async () => {
    await page.mouse.down();
    await across();
  });
  say('painted across', paint);
  const begun = Date.now();
  await page.mouse.up();
  await expect(page.locator('[data-ink]:not([data-ink="0"])')).toHaveCount(0, {
    timeout: 60_000,
  });
  console.log(`S-55 all, on the photo in ${Date.now() - begun} ms`);
  await settle(page);
  console.log(`S-55 and at their own size in ${Date.now() - begun} ms`);
});
