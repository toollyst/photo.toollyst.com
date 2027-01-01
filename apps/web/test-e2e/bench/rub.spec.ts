import { expect, test, ui } from '../fixtures';
import { at100 } from '../masks/refined';
import { drawn, setLine, takeRetouch } from '../retouch/retouch';
import { onScreen, type XY } from '../selection/area-draw';
import { moves } from './moves';
import { openWall } from './wall';

/*
 * How closely the rubbing brush follows a hand on a photo of 24 MP
 * (docs/build/items/N-24.md): the window's own work for each move of a
 * 300 px brush, and how long from letting go until the photo is drawn
 * whole. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/rub --project=bench
 */

test.beforeEach(() => test.setTimeout(900_000));

const SIZE: XY = [6000, 4000];

test('rubbing on 24 MP', async ({ page }) => {
  await openWall(page, SIZE);
  await takeRetouch(page, 'rub');
  await setLine(page, 'Brush size', 300);
  for (const near of [false, true]) {
    if (near) await at100(page);
    const where = near ? '100 %' : 'whole';
    for (const mode of ['smudge', 'blur', 'sharpen'] as const) {
      await ui(page).column.locator(`[data-rub="${mode}"]`).click();
      const from = await onScreen(page, SIZE, [SIZE[0] / 2, SIZE[1] / 2]);
      const { half, most, worst } = await moves(page, from, (i) => [
        3 * i,
        30 * Math.sin(i / 8),
      ]);
      await page.mouse.up();
      const since = Date.now();
      await drawn(page);
      const whole = Date.now() - since;
      console.log(
        `N-24 ${where} ${mode}: a move's work ${half.toFixed(1)}, 95% ${most.toFixed(1)}, worst ${worst.toFixed(1)} ms; drawn in ${whole} ms`,
      );
      expect.soft(most, `${where} ${mode}`).toBeLessThanOrEqual(16);
      expect.soft(whole, `${where} ${mode}, drawn`).toBeLessThanOrEqual(3000);
      await page.keyboard.press('ControlOrMeta+z');
      await drawn(page);
    }
  }
});
