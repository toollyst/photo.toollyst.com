import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import { onScreen, type XY } from '../area-draw';
import { expect, openWithPicker, settle, test } from '../fixtures';
import { editing, withPath } from '../pen';
import { tellMoves, traced } from './traced';

/*
 * A point of a path of 500 dragged on 24 MP (docs/build/items/S-50.md): what
 * each move costs the window, and how long until the picture has followed.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/pen --project=bench
 */

const SIZE: XY = [6000, 4000];
const COUNT = 500;

/** A ring of 500 smooth points. */
const ring = () => {
  const at = (i: number, far = 0.5) => {
    const turn = (i / COUNT) * 2 * Math.PI;
    const wave = far * (0.9 + 0.1 * Math.sin(turn * 25));
    return {
      x: 0.5 + wave * Math.cos(turn),
      y: 0.5 + wave * Math.sin(turn),
    };
  };
  return [
    {
      closed: true,
      points: Array.from({ length: COUNT }, (_, i) => ({
        ...at(i),
        in: at(i - 0.3),
        out: at(i + 0.3),
      })),
    },
  ];
};

/** Where the picture changed after each move, in ms since it. */
async function follows(page: Page, places: XY[]) {
  await page.evaluate(() => {
    const seen = { moves: [] as number[], pictures: [] as number[] };
    Object.assign(window, { __seen: seen });
    addEventListener('pointermove', () => seen.moves.push(performance.now()), {
      capture: true,
    });
    const small = new OffscreenCanvas(64, 64).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    let last = '';
    const look = () => {
      const [stage] = [
        ...document.querySelectorAll<HTMLCanvasElement>('[data-stage] canvas'),
      ].sort((a, b) => b.width * b.height - a.width * a.height);
      small.drawImage(stage, 0, 0, 64, 64);
      const now = small.getImageData(0, 0, 64, 64).data.join();
      if (last && now !== last) seen.pictures.push(performance.now());
      last = now;
      requestAnimationFrame(look);
    };
    look();
  });
  for (const place of places) {
    await page.mouse.move(...place);
    await page.waitForTimeout(150);
  }
  return page.evaluate(() => {
    const { moves, pictures } = (
      window as unknown as {
        __seen: { moves: number[]; pictures: number[] };
      }
    ).__seen;
    return moves.flatMap((move) => {
      const next = pictures.find((time) => time > move);
      return next ? [next - move] : [];
    });
  });
}

test('one point of 500 dragged on 24 MP', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });
  await settle(page);
  await withPath(page, {
    path: ring(),
    placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
    fill: '#cc3344',
  });
  await page.keyboard.press('a');
  await expect.poll(editing(page).count).toBe(COUNT);
  await settle(page);
  // The first of them: the ring's right end.
  const from = await onScreen(page, SIZE, [
    6000 * (0.1 + 0.8 * 0.95) - 0.5,
    2000 - 0.5,
  ]);
  const way = (count: number, off = 0): XY[] =>
    Array.from({ length: count }, (_, i) => [
      from[0] - (off + i + 1) * 3,
      from[1] + (i + 1),
    ]);
  await page.mouse.move(...from);
  await page.mouse.down();
  tellMoves(
    'S-50 a point of 500, 24 MP',
    await traced(browser, page, async () => {
      for (const place of way(60)) {
        await page.mouse.move(...place);
        await page.waitForTimeout(16);
      }
    }),
    // The line and its points are to follow within 45 ms.
    { budget: false },
  );
  await expect.poll(editing(page).picked).toBe(1);
  await page.waitForTimeout(500);
  const late = (await follows(page, way(20, 60))).sort((a, b) => a - b);
  console.log(
    `S-50 the picture after a move: median ${late[late.length >> 1]?.toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms, of ${late.length}`,
  );
  await page.mouse.up();
});
