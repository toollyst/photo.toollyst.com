import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import type { XY } from '../area-draw';
import { addLayer, call } from '../engine/agent';
import {
  expect,
  openWithPicker,
  settle,
  stubPaper,
  test,
  ui,
} from '../fixtures';
import { spot } from '../pen';
import { traced } from './traced';

/*
 * From letting go of a stroke to its shape on the photo, on 24 MP with 20
 * shapes (docs/build/items/S-51.md), and the longest the window was held.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/hand-paths --project=bench
 */

const SIZE: XY = [6000, 4000];

/** Draws, and tells how long after letting go the layers and the picture were others. */
async function timed(page: Page, places: XY[]) {
  const at = await Promise.all(places.map((place) => spot(page, place, SIZE)));
  await page.mouse.move(...at[0]);
  await page.mouse.down();
  for (const place of at.slice(1)) await page.mouse.move(...place);
  await page.evaluate(() => {
    const seen: { up?: number; ink?: number } = {};
    Object.assign(window, { __seen: seen });
    addEventListener(
      'pointerup',
      () => {
        seen.up = performance.now();
        // What was let go of stands over the photo till it is drawn with it.
        let stood = false;
        const look = () => {
          const stands = document.querySelector(
            '[data-ink]:not([data-ink="0"])',
          );
          if (stands) stood = true;
          else if (stood) {
            seen.ink = performance.now();
            seer.disconnect();
          }
        };
        const seer = new MutationObserver(look);
        seer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['data-ink'],
        });
        look();
      },
      { once: true, capture: true },
    );
  });
  await page.mouse.up();
  await page.waitForFunction(
    () => (window as unknown as { __seen: { ink?: number } }).__seen.ink,
  );
  return page.evaluate(() => {
    const { up = 0, ink = 0 } = (
      window as unknown as { __seen: { up?: number; ink?: number } }
    ).__seen;
    return Math.round(ink - up);
  });
}

/** Drawn over all the shapes, as a rule; under them all, everything over it is drawn again. */
for (const over of [true, false]) {
  test(`strokes ${over ? 'over' : 'under'} 20 shapes on 24 MP`, async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    await stubPaper(page);
    await page.goto('/');
    await openWithPicker(page, [await largeScene(page)]);
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
      timeout: 120_000,
    });
    let top = '';
    for (let i = 0; i < 20; i++) {
      const { stepId } = await addLayer(page, 'layer:shape', {
        shape: i % 2 ? 'ellipse' : 'rect',
        fill: '#cc3344',
        placement: {
          x: 0.05 + (i % 5) * 0.18,
          y: 0.05 + Math.floor(i / 5) * 0.23,
          width: 0.14,
          height: 0.18,
          rotation: i * 7,
        },
      });
      top = stepId as string;
    }
    await call(page, 'select', {
      photoId: null,
      id: over ? top : 'source',
      same: null,
    });
    await settle(page);
    const { column } = ui(page);
    const wave = Array.from(
      { length: 120 },
      (_, i): XY => [600 + i * 40, 2000 + 900 * Math.sin(i / 14)],
    );
    for (const [key, way] of [
      ['n', 'line'],
      ['n', 'blob'],
      ['Shift+E', 'erase'],
    ]) {
      if (!(await column.locator(`[data-way="${way}"]`).count())) {
        await page.keyboard.press(key);
      }
      await column.locator(`[data-way="${way}"]`).click();
      const took: number[] = [];
      const { tasks } = await traced(browser, page, async () => {
        for (let i = 0; i < 3; i++) {
          took.push(
            await timed(
              page,
              wave.map(([x, y]) => [x, y + i * 60]),
            ),
          );
          await settle(page);
        }
      });
      console.log(
        `S-51 ${way}, ${over ? 'over' : 'under'} the shapes: on the photo ${took.join(', ')} ms after letting go; the window held at most ${Math.max(...tasks.map((task) => task.took)).toFixed(0)} ms`,
      );
    }
  });
}
