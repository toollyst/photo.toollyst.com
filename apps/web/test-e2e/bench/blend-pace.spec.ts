import { addLayer, call } from '../engine/agent';
import { notBusy, openWithPicker, settle, test } from '../fixtures';
import { handleAt } from '../layers/blend-pace';
import { largeScene } from '../screens/add-sheet';
import { follows } from './follows';
import { tellMoves, traced } from './traced';

/*
 * A handle of a blend of thirty steps dragged on 24 MP
 * (docs/build/items/N-06.md): what each move costs the window, and how long
 * until the steps have followed.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/blend-pace --project=bench
 */

test('thirty steps gathered', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await notBusy(page, { timeout: 120_000 });
  const ends: string[] = [];
  for (const [x, fill] of [
    [0.1, '#101010'],
    [0.85, '#ff4040'],
  ] as const) {
    const { stepId } = await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      fill,
      placement: { x, y: 0.45, width: 0.05, height: 0.075, rotation: 0 },
    });
    ends.push(String(stepId));
  }
  const [from, to] = ends;
  await call(page, 'blend', {
    photoId: null,
    from,
    to,
    count: 30,
    live: { spacing: 'steps' },
  });
  await call(page, 'select', { photoId: null, id: from, same: null });
  await notBusy(page, { timeout: 60_000 });
  await settle(page);
  const at = await handleAt(page, 'start');
  const way = (count: number, off = 0): [number, number][] =>
    Array.from({ length: count }, (_, i) => [
      at.x + Math.sin((off + i + 1) / 10) * 120,
      at.y,
    ]);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  tellMoves(
    'N-06 a blend of 30, 24 MP',
    await traced(browser, page, async () => {
      for (const place of way(60)) {
        await page.mouse.move(...place);
        await page.waitForTimeout(16);
      }
    }),
    { budget: false },
  );
  const late = (await follows(page, way(20, 60))).sort((a, b) => a - b);
  console.log(
    `N-06: the picture after a move: median ${late[late.length >> 1]?.toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms, of ${late.length}`,
  );
  await page.mouse.up();
  const start = Date.now();
  await notBusy(page, { timeout: 60_000 });
  console.log(`N-06: whole again in ${Date.now() - start} ms`);
});
