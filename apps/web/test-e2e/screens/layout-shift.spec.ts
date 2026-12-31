import type { Locator, Page } from '@playwright/test';

import {
  expect,
  layoutChanges,
  measureLayout,
  settle,
  test,
  ui,
} from '../fixtures';
import { editor, LANGUAGES, nothingJumps } from './layout-shift';

/*
 * Nothing may jump: hovering, selecting or adding things must not change the
 * size or place of anything already on screen.
 */

/** Hovers each target, one by one; what moved when. */
async function hoverEach(page: Page, targets: Locator) {
  const count = await targets.count();
  const problems: string[] = [];
  for (let i = 0; i < count; i++) {
    const target = targets.nth(i);
    await page.mouse.move(0, 0);
    await settle(page);
    if (!(await target.isVisible())) continue;
    await target.scrollIntoViewIfNeeded();
    await settle(page);
    const before = await measureLayout(page);
    await target.hover();
    await settle(page);
    const changes = layoutChanges(before, await measureLayout(page));
    if (changes.length) {
      const name =
        (await target.getAttribute('aria-label')) ??
        (await target.innerText()).slice(0, 30);
      problems.push(`hover ${name}: ${changes.slice(0, 3).join(' | ')}`);
    }
  }
  return { count, problems };
}

for (const [path, language, width, height] of [
  [...LANGUAGES[0], 1280, 800],
  [...LANGUAGES[1], 1024, 768],
] as const) {
  test(`hovering anything in the editor moves or resizes nothing, in ${language}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await editor(page, path);
    const { editor: area } = ui(page);
    const { count, problems } = await hoverEach(
      page,
      area.locator('button:not([disabled]), li'),
    );
    expect(count).toBeGreaterThan(15);
    expect(problems).toEqual([]);
  });
}

test('hovering Home’s cards and ways in moves nothing', async ({ page }) => {
  const { topBar, recent, home } = ui(page);
  await editor(page, '/');
  await topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(recent.getByRole('listitem')).toHaveCount(2);
  // What moves on its own on the site's page below (the wall of samples, the
  // tapes, the sticker) is held still here. The page's scroll-driven fades run on the scroll, not the clock, so they
  // never finish and settle would wait them out on every hover; turned off.
  await page.evaluate(() => {
    for (const animation of document.getAnimations())
      if (animation.effect?.getComputedTiming().iterations === Infinity)
        animation.pause();
      else if (!(animation.timeline instanceof DocumentTimeline)) {
        const target = (animation.effect as KeyframeEffect | null)?.target;
        if (target instanceof HTMLElement)
          target.style.setProperty('animation', 'none', 'important');
      }
  });
  await settle(page);
  const { problems } = await hoverEach(
    page,
    home.locator('.home-intro button, li button'),
  );
  expect(problems).toEqual([]);
});

for (const [width, height] of [
  [1280, 800],
  [1024, 768],
] as const) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });
    nothingJumps();
  });
}
