import { expect, type Page } from '@playwright/test';

import { openPhotoCount, test } from '../fixtures';
import { libraryOf } from '../home/library';
import { hold, toPhotos } from '../home/library-finger';
import { importShots, mergedToast, mergeOf } from './merge-shots';
import { isForFingers } from './pages-dialog-finger';

/** Three shots picked by a finger and merged from their menu, every kind looked at on the way. */
export async function mergeByFinger(page: Page) {
  test.setTimeout(150_000);
  await page.goto('/');
  await importShots(page, [
    { name: 'b-1.png', stops: -2 },
    { name: 'b-2.png' },
    { name: 'b-3.png', stops: 2 },
  ]);
  const { press } = libraryOf(page);
  await toPhotos(page);
  await hold(page, press('b-1.png'));
  await press('b-2.png').tap();
  await press('b-3.png').tap();
  await expect(page.getByText('3 selected')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Merge photos…' }).tap();
  const merge = mergeOf(page);
  await merge.ready();
  await expect(merge.view).toHaveAttribute('data-merge-view', 'hdr');
  for (const [kind, id] of [
    ['Panorama', 'panorama'],
    ['HDR panorama', 'hdr-panorama'],
    ['Focus stack', 'focus'],
    ['One over another', 'stack'],
    ['HDR', 'hdr'],
  ]) {
    await merge.kind(kind).tap();
    await expect(merge.view).toHaveAttribute('data-merge-view', id);
    await isForFingers(page, merge.dialog);
  }
  await merge.shot('b-3.png').tap();
  await expect(merge.shot('b-3.png')).toHaveAttribute('aria-pressed', 'false');
  await merge.shot('b-3.png').tap();
  await merge.ready();
  await merge.dialog.getByRole('button', { name: 'Merge', exact: true }).tap();
  await expect(mergedToast(page)).toContainText('b-2-HDR.png', {
    timeout: 60_000,
  });
  await mergedToast(page).getByRole('button', { name: 'Open' }).tap();
  await expect.poll(() => openPhotoCount(page)).toBe(1);
}
