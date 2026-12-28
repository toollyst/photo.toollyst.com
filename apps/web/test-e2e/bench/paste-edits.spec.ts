import { callTool, expect, test } from '../fixtures';
import { importDrawn, libraryOf } from '../library';

/*
 * One photo's edits put on 100 (docs/build/items/S-43.md): how soon a few
 * are shown with them, how long they take to go on, how long the window
 * waits meanwhile, and when their pictures are new. Run by hand, alone on
 * the machine:
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/paste-edits --project=bench
 */

test.use({ diskProfile: true });

const PHOTOS = 101;

const told = (what: string, value: unknown) =>
  console.log(`S-43 ${what}: ${JSON.stringify(value)}`);

test('edits on 100 photos of 24 MP', async ({ page }) => {
  test.setTimeout(600_000);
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
  // Those far down aren't on the page: the first there is it.
  const first = libraryOf(page).cells.first().locator('[data-photo-press]');
  await first.click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  for (const [toolId, values] of [
    ['layer:adjust', { exposure: 20, contrast: 20, saturation: 10 }],
    ['layer:tone', { shadows: 30, highlights: -30 }],
    ['layer:mixer', { orangeSaturation: 20 }],
  ] as const) {
    const made = await callTool(page, 'add_layer', { toolId, values }, 'auto');
    expect(made.isError, made.text).toBeFalsy();
  }
  await page.keyboard.press('ControlOrMeta+Shift+c');
  await expect(page.getByText(/^Edits copied/)).toBeVisible();
  await page.goBack();
  await first.focus();
  await page.keyboard.press('ControlOrMeta+a');
  const waits = () =>
    page.evaluate(() => {
      const kept = window as unknown as { long: number[] };
      kept.long = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) kept.long.push(entry.duration);
      }).observe({ entryTypes: ['longtask'] });
    });
  const longest = () =>
    page.evaluate(() => {
      const { long } = window as unknown as { long: number[] };
      return { longest: Math.round(Math.max(0, ...long)), over50: long.length };
    });
  await waits();
  let from = Date.now();
  await page.keyboard.press('ControlOrMeta+Shift+v');
  const looks = page.locator('[data-paste-look]');
  await expect(looks.locator('canvas').first()).toBeVisible();
  const one = Date.now() - from;
  await expect(looks.locator('canvas')).toHaveCount(6, { timeout: 60_000 });
  told('six shown', {
    first: one,
    all: Date.now() - from,
    ...(await longest()),
  });
  await waits();
  from = Date.now();
  await page.getByRole('button', { name: 'Paste on 100 photos' }).click();
  await expect(page.getByText('Edits pasted on 100 photos')).toBeVisible({
    timeout: 120_000,
  });
  told('pasted on 100', { ms: Date.now() - from, ...(await longest()) });
  await expect(page.locator('[data-redrawn]')).toHaveCount(0, {
    timeout: 500_000,
  });
  told('those on the screen new', Date.now() - from);
  // The last of them, too.
  await page.evaluate(() => {
    const home = document.querySelector('.home-scroll');
    if (home) home.scrollTop = home.scrollHeight;
  });
  await page.waitForTimeout(300);
  await expect(page.locator('[data-redrawn]')).toHaveCount(0, {
    timeout: 500_000,
  });
  told('their pictures', { ms: Date.now() - from, ...(await longest()) });
});
