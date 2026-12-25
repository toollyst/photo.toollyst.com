import type { Page } from '@playwright/test';

import { onScreen, take, type XY } from '../area-draw';
import {
  areaTool,
  type FindTool,
  finder,
  openThings,
  paintedThere,
  readThere,
} from '../find';
import { expect, test, ui } from '../fixtures';
import { edgeOf, edgeThere } from '../selection';
import { THINGS } from '../things';
import { share, tellMoves, traced } from './traced';

/*
 * What finding by hand takes on a photo of 24 MP (docs/build/items/S-21.md):
 * what was found once, found again; how soon the paint follows the hand;
 * and what the window does for it, and while a model runs. The models are
 * stand-ins that answer at once, so the time is the app's own. Run by hand,
 * alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/find-areas --project=bench
 */

const SCALE = 10;
const SIZE: XY = [600 * SCALE, 400 * SCALE];
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const at = (page: Page, [x, y]: readonly [number, number]) =>
  onScreen(page, SIZE, [x * SCALE, y * SCALE]);

test.beforeEach(() => test.setTimeout(240_000));

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });

const tool = async (page: Page, id: FindTool) => {
  await areaTool(page, id).click();
  await expect(areaTool(page, id)).toHaveAttribute('aria-pressed', 'true');
};

/** From the press until the line is there, in ms, by the page's own clock. */
async function untilEdge(page: Page, press: () => Promise<void>) {
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'none');
  await page.evaluate(() => {
    const host = window as unknown as { __took: Promise<number> };
    host.__took = new Promise((resolve) => {
      let from = 0;
      window.addEventListener(
        'pointerdown',
        () => {
          from = performance.now();
        },
        { capture: true, once: true },
      );
      const look = () => {
        const box = document.querySelector(
          '[data-stage] [data-selection-edge="there"]:not([inert] *)',
        );
        if (from && box) resolve(performance.now() - from);
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  });
  await press();
  return page.evaluate(
    () => (window as unknown as { __took: Promise<number> }).__took,
  );
}

test('found once, found again: no model runs, and the line is there within a second', async ({
  page,
}) => {
  const { runs } = await openThings(page, { scale: SCALE });
  await idle(page);
  await take(page, 'm');
  const picks: [string, () => Promise<void>][] = [
    ['the subject', () => finder(page, 'subject').click()],
    ['the background', () => finder(page, 'background').click()],
    ['the sky', () => finder(page, 'sky').click()],
    ['a person', () => ui(page).column.locator('[data-person="2"]').click()],
    ['a depth', async () => page.mouse.click(...(await at(page, [300, 200])))],
    [
      'a thing',
      async () => page.mouse.click(...(await at(page, THINGS.ball.at))),
    ],
  ];
  const tools: Record<string, FindTool> = {
    'a person': 'select-people',
    'a depth': 'depth-range',
    'a thing': 'select-object',
  };
  for (const [what, press] of picks) {
    if (tools[what]) {
      await tool(page, tools[what]);
      await readThere(page);
    }
    await press();
    await edgeThere(page);
    await page.keyboard.press(`${MOD}+d`);
    const before = { ...runs };
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      times.push(await untilEdge(page, press));
      await page.keyboard.press(`${MOD}+d`);
    }
    times.sort((a, b) => a - b);
    console.log(
      `S-21 ${what} again, 24 MP: median ${times[2].toFixed(0)} ms, longest ${times[4].toFixed(0)} ms`,
    );
    expect.soft(times[4], what).toBeLessThan(1000);
    expect(runs, what).toEqual(before);
  }
});

/** Jumps to each place, and how long until it is painted there, in ms. */
async function paintTimes(page: Page, places: XY[]) {
  await page.evaluate(() => {
    const host = window as unknown as { __paints: number[] };
    host.__paints = [];
    const box = document.querySelector(
      '[data-stage] [data-painted]:not([inert] *)',
    );
    if (!box) throw new Error('Nothing is painted on.');
    let from = 0;
    window.addEventListener(
      'pointermove',
      () => {
        from = performance.now();
      },
      true,
    );
    // The canvases change over: the new paint is in front.
    new MutationObserver((changes) => {
      const shown = changes.some(
        ({ target }) =>
          target instanceof HTMLCanvasElement && target.style.opacity === '1',
      );
      if (!shown || !from) return;
      const began = from;
      from = 0;
      requestAnimationFrame(() =>
        host.__paints.push(performance.now() - began),
      );
    }).observe(box, {
      subtree: true,
      attributes: true,
      attributeFilter: ['style'],
    });
  });
  for (const place of places) {
    await page.mouse.move(...place);
    await page.waitForTimeout(100);
    await paintedThere(page);
    await page.waitForTimeout(60);
  }
  const times = await page.evaluate(
    () => (window as unknown as { __paints: number[] }).__paints,
  );
  return times.sort((a, b) => a - b);
}

for (const [id, what, most] of [
  ['select-object', 'a thing', 100],
  ['select-people', 'a person', 100],
  ['select-color', 'a color', 300],
] as const) {
  test(`${what} is painted soon after the hand is there, and the window is free`, async ({
    page,
    browser,
  }) => {
    await openThings(page, { scale: SCALE });
    await idle(page);
    await take(page, 'm');
    await tool(page, id);
    await readThere(page);
    const spots: readonly (readonly [number, number])[] =
      id === 'select-people'
        ? [
            [180, 330],
            [420, 330],
          ]
        : [THINGS.ball.at, THINGS.shirt.at, THINGS.box.at];
    const places = await Promise.all(
      Array.from({ length: 45 }, (_, i) => {
        const [x, y] = spots[i % spots.length];
        return at(page, [x + (i % 5), y + (i % 4)]);
      }),
    );
    await page.mouse.move(...places[0]);
    await paintedThere(page);
    const times = await paintTimes(page, places.slice(1));
    const p95 = share(times, 0.95);
    console.log(
      `S-21 ${what} painted, 24 MP: ${times.length} places, median ${share(times, 0.5).toFixed(0)} ms, p95 ${p95.toFixed(0)} ms`,
    );
    expect(times.length).toBeGreaterThan(20);
    expect.soft(p95, what).toBeLessThan(most);

    // Swept across, a frame a move.
    const [from, to] = [await at(page, [40, 200]), await at(page, [560, 260])];
    tellMoves(
      `S-21 sweeping for ${what}, 24 MP`,
      await traced(browser, page, async () => {
        for (let i = 0; i < 120; i++) {
          const share = i / 119;
          await page.mouse.move(
            from[0] + (to[0] - from[0]) * share,
            from[1] + (to[1] - from[1]) * share,
          );
          await page.waitForTimeout(16);
        }
      }),
    );
  });
}

test('while a model runs, and as the photo is read, the window is free', async ({
  page,
  browser,
}) => {
  const { runs, ended } = await openThings(page, {
    scale: SCALE,
    hold: { sky: 3000, encoder: 3000 },
  });
  await idle(page);
  await take(page, 'm');
  const seen = await traced(browser, page, async () => {
    await finder(page, 'sky').click();
    await expect.poll(() => runs.sky).toBe(1);
    const [from, to] = [await at(page, [40, 200]), await at(page, [560, 260])];
    for (let i = 0; i < 100; i++) {
      await page.mouse.move(
        from[0] + ((to[0] - from[0]) * i) / 99,
        from[1] + ((to[1] - from[1]) * i) / 99,
      );
      await page.waitForTimeout(16);
    }
    await expect.poll(() => ended.sky).toBe(1);
    await edgeThere(page);
    await tool(page, 'select-object');
    await expect.poll(() => ended.encoder, { timeout: 20_000 }).toBe(1);
    await readThere(page);
  });
  // What is pressed and waited for is in it too: only that nothing is long.
  tellMoves('S-21 while a model runs, 24 MP', seen, { budget: false });
});
