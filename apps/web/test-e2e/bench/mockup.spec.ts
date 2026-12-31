import type { Browser, Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { expect, notBusy, openWithPicker, settle, test } from '../fixtures';
import { largeScene } from '../screens/add-sheet';
import { onScreen, type XY } from '../selection/area-draw';
import { follows } from './follows';
import { tellMoves, traced } from './traced';

/*
 * Art slid over a face of something on 24 MP (docs/build/items/N-05.md):
 * what each move costs the window, and how long until the picture has
 * followed.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/mockup --project=bench
 */

const SIZE: XY = [6000, 4000];
const FACES = {
  flat: [0.3, 0.2, 0.7, 0.25, 0.7, 0.8, 0.3, 0.85],
  round: [0.35, 0.2, 0.65, 0.2, 0.63, 0.8, 0.37, 0.8, 0.5, 0.24, 0.5, 0.86],
};

async function slid(
  page: Page,
  browser: Browser,
  what: string,
  mockup: object,
) {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await notBusy(page, { timeout: 120_000 });
  const { layerId } = await addLayer(page, 'layer:text', {
    text: 'PHOTO\nROOM',
    color: '#d02060',
    position: 'free',
    placement: { x: 0.05, y: 0.05, width: 0.2, height: 0.2, rotation: 0 },
  });
  const made = await call(page, 'reshape', {
    photoId: null,
    ids: [String(layerId)],
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane: null,
    mockup,
  });
  await call(page, 'select', {
    photoId: null,
    id: String(made.layerId),
    same: null,
  });
  await page.locator('[data-mockup]').click();
  await expect(page.locator('[data-mockup-net]')).toBeAttached();
  await notBusy(page, { timeout: 60_000 });
  await settle(page);
  const from = await onScreen(page, SIZE, [3000, 2000]);
  const way = (count: number, off = 0): XY[] =>
    Array.from({ length: count }, (_, i) => [
      from[0] + Math.sin((off + i + 1) / 12) * 60,
      from[1] + Math.sin((off + i) / 8) * 30,
    ]);
  await page.mouse.move(...from);
  await page.mouse.down();
  tellMoves(
    `N-05 ${what}, 24 MP`,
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
    `N-05 ${what}: the picture after a move: median ${late[late.length >> 1]?.toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms, of ${late.length}`,
  );
  await page.mouse.up();
  const start = Date.now();
  await notBusy(page, { timeout: 60_000 });
  console.log(`N-05 ${what}: whole again in ${Date.now() - start} ms`);
}

test('on a flat face', ({ page, browser }) =>
  slid(page, browser, 'flat', { face: FACES.flat }));
test('round a can', ({ page, browser }) =>
  slid(page, browser, 'round', { face: FACES.round }));
test('on cloth', ({ page, browser }) =>
  slid(page, browser, 'cloth', { face: FACES.flat, strength: 10 }));
