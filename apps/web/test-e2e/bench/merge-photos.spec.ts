import { execFileSync } from 'node:child_process';

import type { Page } from '@playwright/test';
import { askedToMerge, mergedToast } from '../files/merge-shots';
import { expect, test } from '../fixtures';
import { importFiles, libraryOf } from '../home/library';

/*
 * Shots of 24 MP merged, nine and then twenty-four of them
 * (docs/build/items/S-35.md): how long it takes, how long the window waits
 * meanwhile, and whether what the browser holds grows with the shots. Run
 * by hand, alone on the machine:
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/merge-photos --project=bench
 */

test.use({ diskProfile: true });

const told = (what: string, value: unknown) =>
  console.log(`${what}: ${JSON.stringify(value)}`);

/** What every process of the browser holds now, in MB: what they share counted once. */
const held = () =>
  Math.round(
    execFileSync('bash', [
      '-c',
      `for p in $(pgrep -f 'chrom|headless[-_]shell'); do awk '/^Pss:/ {print $2}' /proc/$p/smaps_rollup 2>/dev/null; done`,
    ])
      .toString()
      .split('\n')
      .reduce((sum, line) => sum + (Number.parseInt(line, 10) || 0), 0) / 1024,
  );

/** Shots of a scene of blocks, `by` pixels on from each other, each at its own light. */
async function shotsOf(page: Page, count: number, by: number) {
  const files: { name: string; bytes: Buffer }[] = [];
  for (let k = 0; k < count; k++) {
    const base64 = await page.evaluate(
      async ({ k, by }) => {
        const canvas = new OffscreenCanvas(6000, 4000);
        const context = canvas.getContext(
          '2d',
        ) as OffscreenCanvasRenderingContext2D;
        context.fillStyle = '#7a8a94';
        context.fillRect(0, 0, 6000, 4000);
        let v = 7;
        const next = () => {
          v = (v * 16807) % 2147483647;
          return v / 2147483647;
        };
        for (let i = 0; i < 9000; i++) {
          const x = next() * 40_000 - k * by;
          const y = next() * 4000;
          const side = 20 + next() * 160;
          const light = 40 + next() * 150;
          const tint = next();
          if (x > 6000 || x < -200) continue;
          context.fillStyle = `rgb(${light} ${light * (0.7 + tint * 0.4)} ${light * (1.1 - tint * 0.4)})`;
          context.fillRect(x, y, side, side * 0.7);
        }
        // The same scene in less light or more.
        context.globalCompositeOperation = 'multiply';
        const level = by ? 255 : 90 + ((k * 53) % 165);
        context.fillStyle = `rgb(${level} ${level} ${level})`;
        context.fillRect(0, 0, 6000, 4000);
        const blob = await canvas.convertToBlob({
          type: 'image/jpeg',
          quality: 0.9,
        });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let text = '';
        for (let i = 0; i < bytes.length; i += 8192) {
          text += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        return btoa(text);
      },
      { k, by },
    );
    files.push({
      name: `shot-${String(k).padStart(2, '0')}.jpg`,
      bytes: Buffer.from(base64, 'base64'),
    });
  }
  return files;
}

for (const [kind, by, only] of [
  ['HDR', 0, 'hdr'],
  ['One over another', 0, 'stack'],
  ['Panorama', 1200, 'panorama'],
] as const) {
  for (const count of [9, 24]) {
    test(`${only}: ${count} shots of 24 MP`, async ({ page }) => {
      test.setTimeout(1_200_000);
      await page.goto('/');
      await importFiles(page, await shotsOf(page, count, by));
      // A new window, with nothing of the drawing in it.
      await page.reload();
      await expect(libraryOf(page).cells.first()).toBeVisible();
      await page.waitForTimeout(3000);
      await page.evaluate(() => {
        const kept = window as unknown as { long: number[] };
        kept.long = [];
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) kept.long.push(entry.duration);
        }).observe({ entryTypes: ['longtask'] });
      });
      const long = () =>
        page.evaluate(() =>
          (window as unknown as { long: number[] }).long
            .splice(0)
            .map(Math.round),
        );
      const idle = held();
      let from = Date.now();
      const merge = await askedToMerge(page);
      await merge.kind(kind).click();
      await expect(merge.stage).toHaveAttribute('aria-busy', 'false', {
        timeout: 600_000,
      });
      told(`${only} ${count} shown`, {
        ms: Date.now() - from,
        over50: await long(),
        as: await merge.view.innerText(),
      });
      from = Date.now();
      await merge.merge();
      let isDone = false;
      void mergedToast(page)
        .waitFor({ timeout: 1_000_000 })
        .then(() => {
          isDone = true;
        });
      let most = 0;
      while (!isDone) {
        most = Math.max(most, held());
        await page.waitForTimeout(250);
      }
      told(`${only} ${count} made`, {
        ms: Date.now() - from,
        idle,
        most,
        over50: await long(),
      });
    });
  }
}
