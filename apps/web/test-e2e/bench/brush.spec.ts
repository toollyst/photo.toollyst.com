import type { Page } from '@playwright/test';
import { takeBrush } from '../brush/brush';
import { settle, test } from '../fixtures';
import { at100 } from '../masks/refined';
import { drawn, setLine } from '../retouch/retouch';
import { onScreen, type XY } from '../selection/area-draw';
import { openWall } from './wall';

/*
 * How closely the Brush follows a hand on a photo of 24 MP
 * (docs/build/items/S-74.md): from a move of the pointer until its paint
 * is on the stage's canvas, as the browser tells of it. Run by hand, alone
 * on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/brush --project=bench
 */

test.beforeEach(async ({ page }) => {
  test.setTimeout(600_000);
  // What the brush's own thread takes of it.
  await page.addInitScript(() => {
    const host = window as unknown as { __took: number[] };
    host.__took = [];
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name !== 'photo-brush') return;
        this.addEventListener('message', ({ data }) =>
          host.__took.push(data.took),
        );
      }
    };
  });
});

const SIZE: XY = [6000, 4000];

const at = (values: number[], share: number) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length * share)] ??
  Number.NaN;

/** Notes when each move is heard, and when the canvas over the photo is drawn on next. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const host = window as unknown as { __late: number[] };
    host.__late = [];
    let moved = 0;
    window.addEventListener(
      'pointermove',
      (event) => {
        if (event.buttons) moved ||= performance.now();
      },
      true,
    );
    const { clearRect } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.clearRect = function (...box) {
      const on = this.canvas;
      if (moved && on instanceof HTMLCanvasElement && on.dataset.strokeLive) {
        host.__late.push(performance.now() - moved);
        moved = 0;
      }
      clearRect.apply(this, box);
    };
  });

for (const zoomed of [false, true]) {
  test(`a brush on 24 MP, ${zoomed ? 'at 100 %' : 'the whole photo seen'}`, async ({
    page,
  }) => {
    await openWall(page, SIZE);
    if (zoomed) await at100(page);
    await takeBrush(page);
    await setLine(page, 'Steady hand', 0);
    await watch(page);
    for (const size of [100, 400, 1000, 2500]) {
      await setLine(page, 'Brush size', size);
      await page.evaluate(() => {
        Object.assign(window, { __late: [], __took: [] });
      });
      const middle = await onScreen(page, SIZE, [3000, 2000]);
      const [x, y] = middle;
      await page.mouse.move(x - 250, y);
      await page.mouse.down();
      for (let i = 0; i < 120; i++) {
        await page.mouse.move(x - 250 + i * 4, y + 120 * Math.sin(i / 14));
        await page.waitForTimeout(8);
      }
      const { __late: late, __took: took } = await page.evaluate(() => {
        const { __late, __took } = window as unknown as {
          __late: number[];
          __took: number[];
        };
        return { __late, __took };
      });
      const from = Date.now();
      await page.mouse.up();
      await drawn(page);
      console.log(
        `${zoomed ? '100 %' : 'whole'} ${size} px: ${late.length} steps, median ${at(late, 0.5).toFixed(1)}, p95 ${at(late, 0.95).toFixed(1)}, most ${at(late, 0.999).toFixed(1)} ms, of it the thread's ${at(took, 0.5).toFixed(1)}, ${at(took, 0.95).toFixed(1)}; on the photo in ${Date.now() - from} ms`,
      );
    }
    await settle(page);
  });
}
