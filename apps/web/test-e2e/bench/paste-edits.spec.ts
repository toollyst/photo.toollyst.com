import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';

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
  console.log(`${what}: ${JSON.stringify(value)}`);

/** Starts hearing how long the window waits. */
const waits = (page: Page) =>
  page.evaluate(() => {
    const kept = window as unknown as { long: number[] };
    kept.long = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) kept.long.push(entry.duration);
    }).observe({ entryTypes: ['longtask'] });
  });
const longest = (page: Page) =>
  page.evaluate(() => {
    const { long } = window as unknown as { long: number[] };
    return { longest: Math.round(Math.max(0, ...long)), over50: long.length };
  });

/** Every photo on Home, the first of them opened. */
async function firstOfAll(page: Page) {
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
  return first;
}

test('edits on 100 photos of 24 MP', async ({ page }) => {
  test.setTimeout(600_000);
  const first = await firstOfAll(page);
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
  await waits(page);
  let from = Date.now();
  await page.keyboard.press('ControlOrMeta+Shift+v');
  const looks = page.locator('[data-paste-look]');
  await expect(looks.locator('canvas').first()).toBeVisible();
  const one = Date.now() - from;
  await expect(looks.locator('canvas')).toHaveCount(6, { timeout: 60_000 });
  told('six shown', {
    first: one,
    all: Date.now() - from,
    ...(await longest(page)),
  });
  await waits(page);
  from = Date.now();
  await page.getByRole('button', { name: 'Paste on 100 photos' }).click();
  await expect(page.getByText('Edits pasted on 100 photos')).toBeVisible({
    timeout: 120_000,
  });
  told('pasted on 100', { ms: Date.now() - from, ...(await longest(page)) });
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
  told('their pictures', { ms: Date.now() - from, ...(await longest(page)) });
});

/** An action of four steps played on the other hundred: `asks` is one of each photo's own. */
for (const asks of [false, true]) {
  test(`an action of four steps on 100 photos of 24 MP${asks ? ', one of them Auto' : ''}`, async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const first = await firstOfAll(page);
    const does = async (tool: string, args: Record<string, unknown>) => {
      const made = await callTool(page, tool, args, 'auto');
      expect(made.isError, made.text).toBeFalsy();
    };
    await does('actions', { action: 'record', name: 'Look' });
    if (asks) {
      await page.getByRole('button', { name: 'Auto', exact: true }).click();
      await expect(page.locator('[data-recording]')).toContainText('1 step', {
        timeout: 20_000,
      });
    } else {
      await does('add_layer', {
        toolId: 'layer:adjust',
        values: { exposure: 20 },
      });
    }
    for (const [toolId, values] of [
      ['layer:crop', { area: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } }],
      ['layer:vignette', { amount: -30 }],
      ['layer:text', { text: 'Seoul' }],
    ] as const) {
      await does('add_layer', { toolId, values });
    }
    await does('actions', { action: 'stop' });
    await page.goBack();
    await first.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await waits(page);
    let from = Date.now();
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Play an action…' }).click();
    const looks = page.locator('[data-paste-look]');
    await expect(looks.locator('canvas').first()).toBeVisible({
      timeout: 30_000,
    });
    const one = Date.now() - from;
    await expect(looks.locator('canvas')).toHaveCount(6, { timeout: 60_000 });
    told('six shown', {
      first: one,
      all: Date.now() - from,
      ...(await longest(page)),
    });
    await waits(page);
    from = Date.now();
    await page
      .getByRole('button', { name: `Play on ${PHOTOS} photos` })
      .click();
    await expect(page.getByText(`Played on ${PHOTOS} photos`)).toBeVisible({
      timeout: 600_000,
    });
    told('played', { ms: Date.now() - from, ...(await longest(page)) });
  });
}
