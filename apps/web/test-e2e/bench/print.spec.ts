import type { Page } from '@playwright/test';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { largeScene } from '../screens/add-sheet';
import { moves } from './moves';

/*
 * The print preview on 24 MP (docs/build/items/S-83.md): how long until the
 * stage shows the print, another view of it and another paper, and what a
 * value dragged under it costs. Not a test: run by hand, alone on the
 * machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/print --project=bench
 */

test.beforeEach(() => test.setTimeout(170_000));

/** Until the stage's canvas is another picture, in ms. */
async function until(page: Page, act: () => Promise<unknown>) {
  const sum = () =>
    page.evaluate(() => {
      const from = document.querySelector<HTMLCanvasElement>(
        '[data-stage] canvas[role="img"]',
      );
      // One not drawn on yet has no size of its own.
      if (!from?.hasAttribute('width')) return '';
      const canvas = new OffscreenCanvas(24, 16);
      const context = canvas.getContext('2d');
      context?.drawImage(from, 0, 0, 24, 16);
      return String(context?.getImageData(0, 0, 24, 16).data);
    });
  const before = await sum();
  const start = Date.now();
  await act();
  await expect
    .poll(async () => ['', before].includes(await sum()), { intervals: [10] })
    .toBe(false);
  return Date.now() - start;
}

test('24 MP', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await settle(page);
  await page.waitForTimeout(2000);
  const bar = page.locator('[data-print-bar]');
  const told: Record<string, number> = {};
  told.first = await until(page, () => page.keyboard.press('Shift+y'));
  for (const name of ['What changes', 'Inks', 'What changes']) {
    told[`${name}${name in told ? ' again' : ''}`] = await until(page, () =>
      bar.getByRole('button', { name, exact: true }).click(),
    );
  }
  await bar.getByRole('button', { name: /^Printed on/ }).click();
  told.paper = await until(page, () =>
    page.getByRole('radio', { name: 'Uncoated paper' }).click(),
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+y');
  await page.waitForTimeout(500);
  told.again = await until(page, () => page.keyboard.press('Shift+y'));
  console.log('S-83 ms:', JSON.stringify(told));
  const slider = ui(page).column.getByRole('slider').first();
  const box = await slider.boundingBox();
  if (!box) throw new Error('no slider');
  const { half, most } = await moves(
    page,
    [box.x + box.width / 2, box.y + box.height / 2],
    (i) => [i, 0],
  );
  await page.mouse.up();
  console.log(`S-83 exposure under it: half ${half}, p95 ${most} ms`);
});
