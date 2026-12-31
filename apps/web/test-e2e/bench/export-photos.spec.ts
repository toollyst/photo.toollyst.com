import { execFileSync } from 'node:child_process';

import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';

/*
 * A hundred photos of 24 MP exported to a folder, 2048 px on the long side
 * (docs/build/items/S-45.md): how long it takes, how long the window waits
 * meanwhile, and whether what the browser holds grows with the photos. Run
 * by hand, alone on the machine:
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/export-photos --project=bench
 */

test.use({ diskProfile: true });

const PHOTOS = 100;

const told = (what: string, value: unknown) =>
  console.log(`${what}: ${JSON.stringify(value)}`);

/** What every process of the browser holds now, in MB. */
const held = () =>
  Math.round(
    execFileSync('ps', ['-eo', 'rss=,args='])
      .toString()
      .split('\n')
      .filter((line) => /chrom|headless[-_]shell/i.test(line))
      .reduce((sum, line) => sum + Number.parseInt(line, 10), 0) / 1024,
  );

const files = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('Exports', { create: true });
    let count = 0;
    for await (const _ of (
      folder as unknown as { keys(): AsyncIterable<string> }
    ).keys()) {
      count++;
    }
    return count;
  });

test('100 photos of 24 MP to a folder', async ({ page }) => {
  test.setTimeout(900_000);
  await page.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle('Exports', {
          create: true,
        }),
    });
  });
  await page.goto('/');
  await importDrawn(
    page,
    Array.from({ length: PHOTOS }, (_, i) => ({
      name: `photo-${String(i).padStart(3, '0')}.jpg`,
      width: 6000,
      height: 4000,
      color: `hsl(${(i % 6) * 60} 40% ${30 + (i % 3) * 15}%)`,
    })),
  );
  told('imported', PHOTOS);
  await libraryOf(page).cells.first().locator('[data-photo-press]').focus();
  await page.keyboard.press('ControlOrMeta+a');
  let from = Date.now();
  await page.keyboard.press('ControlOrMeta+Shift+e');
  const dialog = page.locator('[data-slot="dialog-content"]');
  await expect(dialog.locator('[data-export-preview]')).toHaveAttribute(
    'aria-busy',
    'false',
    { timeout: 60_000 },
  );
  told('first shown', Date.now() - from);
  await dialog
    .locator('button[aria-pressed]')
    .filter({ hasText: 'For the web' })
    .click();
  await dialog.getByRole('button', { name: 'Pick a folder…' }).click();
  await page.evaluate(() => {
    const kept = window as unknown as { long: number[] };
    kept.long = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) kept.long.push(entry.duration);
    }).observe({ entryTypes: ['longtask'] });
  });
  from = Date.now();
  await dialog.getByRole('button', { name: `Export ${PHOTOS} photos` }).click();
  let next = 10;
  await expect(async () => {
    const count = await files(page);
    if (count >= next) {
      told(`after ${count}`, { ms: Date.now() - from, mb: held() });
      next = count + 10;
    }
    await expect(page.getByText(`${PHOTOS} files exported`)).toBeVisible({
      timeout: 400,
    });
  }).toPass({ timeout: 800_000, intervals: [100] });
  told('exported', {
    ms: Date.now() - from,
    files: await files(page),
    ...(await page.evaluate(() => {
      const { long } = window as unknown as { long: number[] };
      return {
        longest: Math.round(Math.max(0, ...long)),
        over50: long.length,
      };
    })),
  });
  expect(await files(page)).toBe(PHOTOS);
});
