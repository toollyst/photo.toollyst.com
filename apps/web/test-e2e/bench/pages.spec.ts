import { execFileSync } from 'node:child_process';

import { expect, test } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';

/*
 * A hundred photos of 24 MP nobody opened, made into a print of a hundred
 * pages and a book at 300 ppi (docs/build/items/S-46.md): how long it
 * takes, how long the window waits meanwhile, and whether what the browser
 * holds grows with the pages. Run by hand, alone on the machine:
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/pages --project=bench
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

test('100 photos of 24 MP as a print and as a book', async ({ page }) => {
  test.setTimeout(1_800_000);
  await page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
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
  await page.evaluate(() => {
    const kept = window as unknown as { long: number[] };
    kept.long = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) kept.long.push(entry.duration);
    }).observe({ entryTypes: ['longtask'] });
  });
  const dialog = page.locator('[data-slot="dialog-content"][data-open]');
  for (const [kind, template, save] of [
    ['Print', '1 large with stroke', 'Save as a file…'],
    ['Book', 'One a page', 'Save the book…'],
  ]) {
    await libraryOf(page).cells.first().locator('[data-photo-press]').focus();
    await page.keyboard.press('ControlOrMeta+a');
    let from = Date.now();
    await page.keyboard.press('ControlOrMeta+p');
    await dialog.getByRole('button', { name: kind, exact: true }).click();
    await dialog.getByRole('button', { name: template, exact: true }).click();
    await expect(dialog.locator('[data-pages-stage]')).toHaveAttribute(
      'aria-busy',
      'false',
      { timeout: 60_000 },
    );
    told(`${kind} first shown`, Date.now() - from);
    const whileAsked = await page.evaluate(() => {
      const { long } = window as unknown as { long: number[] };
      return long.splice(0).map(Math.round);
    });
    told(`${kind} asked, tasks over 50 ms`, whileAsked);
    const saved = page.waitForEvent('download', { timeout: 800_000 });
    from = Date.now();
    await dialog.getByRole('button', { name: save }).click();
    let isDone = false;
    void saved.then(() => {
      isDone = true;
    });
    const busy = page
      .locator('[data-slot="toast"]')
      .filter({ hasText: 'Making the pages…' });
    let next = 20;
    while (!isDone) {
      await page.waitForTimeout(200);
      const text = await busy.textContent({ timeout: 200 }).catch(() => '');
      const done = Number(text?.match(/(\d+) of/)?.[1] ?? 0);
      if (done >= next) {
        told(`${kind} after ${done}`, { ms: Date.now() - from, mb: held() });
        next = done + 20;
      }
    }
    const path = await (await saved).path();
    told(`${kind} made`, {
      ms: Date.now() - from,
      mb: held(),
      file: execFileSync('stat', ['-c', '%s', path]).toString().trim(),
      ...(await page.evaluate(() => {
        const { long } = window as unknown as { long: number[] };
        return { over50: long.splice(0).map(Math.round) };
      })),
    });
  }
});
