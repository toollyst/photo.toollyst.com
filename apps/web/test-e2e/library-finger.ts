import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
} from './fixtures';
import { keepLibrary, libraryOf } from './library';

/** A finger that stays on a photo. */
async function hold(page: Page, id: string) {
  const box = await page.locator(`[data-photo="${id}"]`).boundingBox();
  if (!box) throw new Error(`no ${id}`);
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [at],
  });
  await page.waitForTimeout(600);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await cdp.detach();
}

/** Home's photos by a finger: held picks, a press opens, everything within reach. */
export async function byFinger(page: Page) {
  await page.goto('/');
  await keepLibrary(page, 40);
  await page.reload();
  const { cell, cells } = libraryOf(page);
  await expect(cells.first()).toBeAttached();
  await page.evaluate(() => {
    const home = document.querySelector('.home-scroll');
    const bar = document.querySelector('.home-scroll h2');
    if (home && bar) home.scrollTop += bar.getBoundingClientRect().top - 20;
  });
  await expect(cell('kept-00039')).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Home by finger');

  // Held, it is picked, and nothing opens nor asks.
  await hold(page, 'kept-00039');
  await expect(page.getByText('1 selected')).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await cell('kept-00037').tap();
  await expect(page.getByText('2 selected')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  // What can be done to them is a finger's size.
  for (const button of await page
    .locator('.home-scroll .sticky button:visible')
    .all()) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(43);
  }
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Flag' }).tap();
  await page.getByRole('menuitem', { name: 'Pick', exact: true }).tap();
  await expect(cell('kept-00039').locator('[data-marks]')).toBeVisible();
  await page.getByRole('button', { name: 'Deselect' }).tap();
  await expect(page.locator('[data-picked]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Filter' }).tap();
  const panel = page.getByRole('dialog', { name: 'Filter' });
  await panel.getByRole('button', { name: '5 stars' }).tap();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the filters by finger');
  await expect(cells).toHaveCount(6);
}
