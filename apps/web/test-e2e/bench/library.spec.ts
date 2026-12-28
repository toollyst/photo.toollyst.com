import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { keepLibrary } from '../library';

/*
 * How 5,000 photos show, scroll, filter and size on Home
 * (docs/build/items/S-40.md). Run by hand, alone on the machine:
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/library --project=bench
 */

const COUNT = Number(process.env.WORKS ?? 5000);

const told = (what: string, value: unknown) =>
  console.log(`S-40 ${what}: ${JSON.stringify(value)}`);

/** From loading the page to the first photos' pictures. */
async function opened(page: Page) {
  const from = Date.now();
  await page.reload();
  await page.locator('[data-photo]').first().waitFor({ state: 'attached' });
  const listed = Date.now() - from;
  await expect(page.locator('[data-photo] img').first()).toBeAttached();
  return { listed, pictured: Date.now() - from };
}

test('5,000 photos on Home', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await keepLibrary(page, COUNT);
  told('home, every record read', await opened(page));
  // The one file that lists them is written once it is quiet.
  await page.waitForTimeout(3500);
  told('home, from the list', await opened(page));
  told('home, again', await opened(page));

  const scrolled = (by: number) =>
    page.evaluate(async (by) => {
      const home = document.querySelector('.home-scroll');
      if (!home) throw new Error('no Home');
      const long: number[] = [];
      const watch = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) long.push(entry.duration);
      });
      watch.observe({ entryTypes: ['longtask'] });
      const times: number[] = [];
      let blank = 0;
      let last = performance.now();
      for (let i = 0; i < 300; i++) {
        home.scrollTop += by;
        await new Promise((next) => requestAnimationFrame(next));
        const now = performance.now();
        times.push(now - last);
        last = now;
        const seen = [...document.querySelectorAll('[data-photo]')].filter(
          (each) => {
            const box = each.getBoundingClientRect();
            return box.bottom > 60 && box.top < innerHeight;
          },
        );
        blank += seen.filter((each) => !each.querySelector('img')).length;
      }
      watch.disconnect();
      times.sort((a, b) => a - b);
      const at = (part: number) => Math.round(times[Math.floor(300 * part)]);
      return {
        p50: at(0.5),
        p95: at(0.95),
        most: at(0.999),
        long: long.map(Math.round),
        blankPerFrame: blank / 300,
      };
    }, by);
  told('scroll 60 px a frame', await scrolled(60));
  told('scroll 400 px a frame', await scrolled(400));

  /** How long from an action to its first painted frame after. */
  const after = async (act: () => Promise<unknown>, done: string) => {
    await page.evaluate((done) => {
      const told = window as unknown as { from: number; took: number };
      told.took = 0;
      const mark = () => {
        told.from = performance.now();
      };
      addEventListener('pointerdown', mark, { capture: true, once: true });
      addEventListener('keydown', mark, { capture: true, once: true });
      const look = () => {
        if (told.from && document.querySelector(done)) {
          told.took = performance.now() - told.from;
        } else requestAnimationFrame(look);
      };
      told.from = 0;
      look();
    }, done);
    await act();
    return page.evaluate(async () => {
      const told = window as unknown as { took: number };
      while (!told.took) await new Promise((r) => requestAnimationFrame(r));
      return Math.round(told.took);
    });
  };
  await page.getByRole('button', { name: 'Filter' }).click();
  told(
    'filter, 5 stars',
    await after(
      () =>
        page
          .getByRole('dialog')
          .getByRole('button', { name: '5 stars' })
          .click(),
      '[aria-setsize="833"]',
    ),
  );
  await page.keyboard.press('Escape');
  const find = page.getByRole('searchbox', { name: 'Find photos' });
  await find.focus();
  told(
    'words, a key',
    await after(
      () => page.keyboard.press('4'),
      '[aria-setsize]:not([aria-setsize="833"])',
    ),
  );
  told(
    'order by name',
    await (async () => {
      await page.getByRole('button', { name: 'Order: Last edited' }).click();
      const name = page.getByRole('menuitem', { name: 'Name' });
      return after(() => name.click(), 'button[aria-label="Order: Name"]');
    })(),
  );
});

test('importing 24 MP photos: how many a second, and whether Home stays quick', async ({
  page,
}, info) => {
  test.setTimeout(400_000);
  await page.goto('/');
  const made = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(6000, 4000);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    for (let i = 0; i < 20_000; i++) {
      context.fillStyle = `hsl(${(i * 137) % 360} 60% ${30 + (i % 40)}%)`;
      context.fillRect((i * 97) % 6000, (i * 61) % 4000, 60, 60);
    }
    const blob = await canvas.convertToBlob({
      type: 'image/jpeg',
      quality: 0.92,
    });
    const reader = new FileReader();
    reader.readAsDataURL(blob);
    await new Promise((done) => {
      reader.onload = done;
    });
    return String(reader.result).split(',')[1];
  });
  const at = join(info.outputDir, 'card');
  mkdirSync(at, { recursive: true });
  const COUNT = Number(process.env.PHOTOS ?? 200);
  for (let i = 0; i < COUNT; i++) {
    writeFileSync(join(at, `IMG_${i}.jpg`), Buffer.from(made, 'base64'));
  }
  await page.evaluate(() => {
    Object.assign(window, { showDirectoryPicker: undefined });
  });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: 'A folder' }).click(),
  ]);
  await chooser.setFiles(at);
  const go = page.getByRole('button', { name: `Import ${COUNT} photos` });
  await go.waitFor();
  await page.evaluate(() => {
    const long: number[] = [];
    Object.assign(window, { long });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        long.push(Math.round(entry.duration));
      }
    }).observe({ entryTypes: ['longtask'] });
  });
  const from = Date.now();
  await go.click();
  await page
    .getByText(`${COUNT} photos imported`)
    .waitFor({ timeout: 300_000 });
  const took = Date.now() - from;
  told('import', {
    perSecond: Math.round((COUNT / took) * 10_000) / 10,
    long: await page.evaluate(
      () => (window as unknown as { long: number[] }).long,
    ),
  });
});
