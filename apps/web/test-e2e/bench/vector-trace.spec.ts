import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { traced } from './traced';

/*
 * Image trace (docs/build/items/S-57.md) of a logo and a photo of 24 MP:
 * how long until the shapes are seen, how long another detail takes, how
 * long it takes to be put on, and how long the window is held.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/vector-trace --project=bench
 */

/** A logo drawn in the page, as large as asked: rings, a star and letters. */
const logo = (page: Page, width: number, height: number) =>
  page.evaluate(
    async ([w, h]) => {
      const canvas = new OffscreenCanvas(w, h);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, w, h);
      context.scale(w / 600, h / 400);
      const ring = (x: number, y: number, r: number, color: string) => {
        context.fillStyle = color;
        context.beginPath();
        context.arc(x, y, r, 0, 7);
        context.fill();
      };
      ring(160, 160, 110, '#e02020');
      ring(160, 160, 80, '#ffd020');
      context.fillStyle = '#2040e0';
      context.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 28 : 70;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        context.lineTo(160 + r * Math.cos(a), 160 + r * Math.sin(a));
      }
      context.fill();
      context.fillStyle = '#107050';
      context.font = 'bold 84px serif';
      context.fillText('Seagull', 270, 190);
      context.font = '34px sans-serif';
      context.fillText('fish & chips, daily', 270, 250);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return btoa(text);
    },
    [width, height],
  );

const KINDS: Record<string, [number, number] | null> = {
  'a logo of 600 × 400': [600, 400],
  'a logo of 24 MP': [6000, 4000],
  'a photo of 24 MP': null,
};

for (const [name, size] of Object.entries(KINDS)) {
  test(name, async ({ page, browser }) => {
    test.setTimeout(240_000);
    await page.goto('/');
    await openWithPicker(page, [
      size
        ? {
            name: 'logo.png',
            mimeType: 'image/png',
            buffer: Buffer.from(await logo(page, ...size), 'base64'),
          }
        : await largeScene(page),
    ]);
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
      timeout: 120_000,
    });
    await settle(page);
    const { column } = ui(page);
    const said = column.locator('[data-trace-said]');
    const seen = page.locator('[data-looking]');
    const most = (tasks: { took: number }[]) =>
      Math.max(0, ...tasks.map(({ took }) => took)).toFixed(0);
    const took: string[] = [];
    const time = async (what: string, act: () => Promise<unknown>) => {
      const work = await traced(browser, page, async () => {
        const begun = Date.now();
        await act();
        took.push(`${what} ${Date.now() - begun} ms`);
      });
      took.push(`(window held ${most(work.tasks)} ms)`);
    };
    await time('seen', async () => {
      await column.locator('[data-feature="trace"]').click();
      await expect(said).toContainText('points', { timeout: 200_000 });
      await expect(seen).toHaveCount(1, { timeout: 30_000 });
    });
    const counted = await said.textContent();
    await time('another detail', async () => {
      const detail = column.getByRole('spinbutton', { name: 'Detail' });
      await detail.fill('40');
      await detail.press('Enter');
      await expect(said).not.toHaveText(counted ?? '', { timeout: 200_000 });
      await expect(said).toContainText('points', { timeout: 200_000 });
    });
    await time('put on', async () => {
      await column.getByRole('button', { name: 'Apply', exact: true }).click();
      await expect(seen).toHaveCount(0, { timeout: 60_000 });
    });
    console.log(`S-57 ${name}: ${counted}; ${took.join(', ')}`);
  });
}
