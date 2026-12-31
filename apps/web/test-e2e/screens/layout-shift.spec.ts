import type { Locator, Page } from '@playwright/test';

import {
  expect,
  LONG_NAME,
  layoutChanges,
  measureLayout,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
} from '../fixtures';

/*
 * Nothing may jump: hovering, selecting or adding things must not change the
 * size or place of anything already on screen.
 */

/** Rows, tabs, bars and buttons: the things whose size a person would see change. */
const ITEMS = 'li, [role="tab"], [role="toolbar"], nav, header, button';

/** A photo with text and a shape on it, the stack showing names. */
async function editor(page: Page) {
  const { layers, layerRows, dock } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo(LONG_NAME, 640, 400)]);
  await page.keyboard.press('t');
  await dock.getByRole('button', { name: 'Add' }).click();
  const add = page.getByRole('dialog', { name: 'Add' });
  await add.getByRole('tab', { name: 'Shapes' }).click();
  await add.getByRole('button', { name: 'Rectangle', exact: true }).click();
  await expect(layerRows).toHaveCount(3);
  await layers.getByRole('button', { name: 'Show layer names' }).click();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await settle(page);
}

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

test('hovering anything in the editor moves or resizes nothing', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await editor(page);
  const { editor: area } = ui(page);
  const { count, problems } = await hoverEach(
    page,
    area.locator('button:not([disabled]), li'),
  );
  expect(count).toBeGreaterThan(15);
  expect(problems).toEqual([]);
});

test('hovering Home’s cards and ways in moves nothing', async ({ page }) => {
  const { topBar, recent, home } = ui(page);
  await editor(page);
  await topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(recent.getByRole('listitem')).toHaveCount(1);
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

test('selecting layers keeps every item the same size', async ({ page }) => {
  const { layerRows } = ui(page);
  await editor(page);
  const problems: string[] = [];
  for (const index of [2, 1, 0, 2]) {
    const before = await measureLayout(page, ITEMS);
    await layerRows.nth(index).getByRole('button').first().click();
    await page.mouse.move(0, 0);
    await settle(page);
    const changes = layoutChanges(
      before,
      await measureLayout(page, ITEMS),
      true,
    );
    if (changes.length)
      problems.push(`select ${index}: ${changes.slice(0, 3).join(' | ')}`);
  }
  expect(problems).toEqual([]);
});

test('adding layers keeps the rows already there the same size', async ({
  page,
}) => {
  const { layerRows, layers } = ui(page);
  await editor(page);
  const problems: string[] = [];
  for (let n = 0; n < 4; n++) {
    await page.mouse.move(0, 0);
    await settle(page);
    const before = await measureLayout(page, 'nav li');
    await page.keyboard.press('t');
    await expect(layerRows).toHaveCount(4 + n);
    await page.mouse.move(0, 0);
    await settle(page);
    const changes = layoutChanges(
      before,
      await measureLayout(page, 'nav li'),
      true,
    );
    if (changes.length)
      problems.push(`add text ${n}: ${changes.slice(0, 3).join(' | ')}`);
  }
  await expect(layers).toBeVisible();
  expect(problems).toEqual([]);
});
