import type { Locator, Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
} from '../fixtures';
import { keepLibrary, libraryOf } from './library';

/** A finger that stays on a photo. */
export async function hold(page: Page, photo: Locator) {
  const box = await photo.boundingBox();
  if (!box) throw new Error('no photo');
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

/** The same while the page is busy, and comes to it only once the finger is gone. */
async function holdWhileBusy(page: Page, photo: Locator) {
  const box = await photo.boundingBox();
  if (!box) throw new Error('no photo');
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [at],
  });
  const busy = page.evaluate(() => {
    for (const end = performance.now() + 900; performance.now() < end; );
  });
  await page.waitForTimeout(600);
  const up = cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await Promise.all([busy, up]);
  await cdp.detach();
}

/** Home scrolled until its photos have the screen. */
export const toPhotos = (page: Page) =>
  page.evaluate(() => {
    const home = document.querySelector('.home-scroll');
    const bar = document.querySelector('.home-scroll h2');
    if (home && bar) home.scrollTop += bar.getBoundingClientRect().top - 20;
  });

/** Home's photos by a finger: held picks, a press opens, everything within reach. */
export async function byFinger(page: Page) {
  await page.goto('/');
  await keepLibrary(page, 40);
  await page.reload();
  const { cell, cells } = libraryOf(page);
  await expect(cells.first()).toBeAttached();
  await toPhotos(page);
  await expect(cell('kept-00039')).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Home by finger');

  // Held, it is picked, and nothing opens nor asks.
  await hold(page, cell('kept-00039'));
  await expect(page.getByText('1 selected')).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await cell('kept-00037').tap();
  await expect(page.getByText('2 selected')).toBeVisible();
  await holdWhileBusy(page, cell('kept-00036'));
  await expect(page.getByText('3 selected')).toBeVisible();
  await cell('kept-00036').tap();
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
