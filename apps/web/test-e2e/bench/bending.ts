import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import type { XY } from '../area-draw';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, settle } from '../fixtures';
import { moves } from './moves';

/** How closely the photo goes with a hand that bends it, on 24 MP: for the speed tests of the tools that do. */

export const SIZE: XY = [6000, 4000];

export const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });

export async function open24(page: Page, started = false) {
  if (!started) await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page);
  // As a photo is most often worked on: drawn, with a correction over it.
  await addLayer(page, 'layer:adjust', { exposure: 0.2 });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await idle(page);
  await settle(page);
}

/** Notes when each move is seen: from the pointer's own time until its picture, or a later one, is laid. */
export async function watchBehind(page: Page) {
  await page.evaluate(() => {
    const behind: number[] = [];
    Object.assign(window, { __behind: behind });
    let moved = 0;
    const asked = new Map<number, number>();
    window.addEventListener(
      'pointermove',
      ({ timeStamp }) => {
        moved = timeStamp;
      },
      { capture: true },
    );
    new MutationObserver((all) => {
      for (const { target, attributeName } of all) {
        const { bentAsked, bentOver } = (target as HTMLElement).dataset;
        if (attributeName === 'data-bent-asked') {
          asked.set(Number(bentAsked), moved);
          continue;
        }
        for (const [id, at] of asked) {
          if (id > Number(bentOver)) continue;
          asked.delete(id);
          if (at) behind.push(performance.now() - at);
        }
      }
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-bent-asked', 'data-bent-over'],
    });
  });
  return async () => {
    const all = await page.evaluate(() =>
      (window as unknown as { __behind: number[] }).__behind.splice(0),
    );
    const sorted = [...all].sort((a, b) => a - b);
    const at = (share: number) =>
      sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ??
      Number.NaN;
    return { half: at(0.5), most: at(0.95), count: all.length };
  };
}

export async function measured(
  page: Page,
  name: string,
  from: XY,
  by: (i: number) => XY,
) {
  const behind = await watchBehind(page);
  const work = await moves(page, from, by);
  const seen = await behind();
  await page.waitForTimeout(400);
  // Told in the page: a test asks once in a while.
  await page.evaluate(() => {
    const drawn = new Promise<{ seen: number; whole: number }>((done) => {
      window.addEventListener(
        'pointerup',
        () => {
          const from = performance.now();
          let seen = 0;
          const look = () => {
            const over = document.querySelector('canvas[data-bent-over]');
            const now = performance.now() - from;
            if (
              !seen &&
              (!over || getComputedStyle(over).visibility === 'hidden')
            ) {
              seen = now;
            }
            const busy = document.querySelector('[aria-busy="true"]');
            if (seen && !busy) done({ seen, whole: now });
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        },
        { once: true, capture: true },
      );
    });
    Object.assign(window, { __drawn: drawn });
  });
  await page.mouse.up();
  const { seen: first, whole } = await page.evaluate(
    () =>
      (
        window as unknown as {
          __drawn: Promise<{ seen: number; whole: number }>;
        }
      ).__drawn,
  );
  console.log(
    `${name}: a move's work half ${work.half.toFixed(1)}, 95% ${work.most.toFixed(1)}, most ${work.worst.toFixed(1)} ms; behind the hand half ${seen.half.toFixed(0)}, 95% ${seen.most.toFixed(0)} ms (${seen.count}); the photo itself seen ${first.toFixed(0)} ms after, in full ${whole.toFixed(0)}`,
  );
  return { work, seen, whole };
}
