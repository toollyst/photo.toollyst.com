import { expect, type Page } from '@playwright/test';

import { expectNoCutText, expectNoHorizontalOverflow, ui } from '../fixtures';
import { infoOf, keepLibrary, libraryOf } from './library';
import { hold, toPhotos } from './library-finger';

/** What is beside Home's photos, by a finger: sheets on a phone. */
export async function sidesByFinger(page: Page, isPhone: boolean) {
  await page.goto('/');
  await keepLibrary(page, 40);
  await page.reload();
  const { cells, cell } = libraryOf(page);
  await expect(cells.first()).toBeAttached();
  await toPhotos(page);
  const close = async () => {
    if (isPhone) await page.getByRole('button', { name: 'Done' }).tap();
  };
  const fits = async (where: string) => {
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, where);
  };

  await page.getByRole('button', { name: 'Collections and keywords' }).tap();
  const side = page.getByRole('navigation', { name: 'What the photos are in' });
  await expect(side).toBeVisible();
  await fits('the list by finger');
  for (const button of await side.locator('button:visible').all()) {
    const box = await button.boundingBox();
    // What opens a keyword is as high as its row.
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(43);
  }
  await side.getByRole('button', { name: /^paris/ }).tap();
  await expect(cells).toHaveCount(6);
  // A phone's sheet has done what it was for.
  if (isPhone) await expect(side).toBeHidden();
  await fits('a keyword’s photos by finger');

  await hold(page, cell('kept-00035'));
  await cell('kept-00028').tap();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Add to a collection' }).tap();
  await page.getByRole('menuitem', { name: 'New collection…' }).tap();
  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByLabel('Name').fill('Paris in the rain');
  await dialog.getByRole('button', { name: 'Create' }).tap();
  await expect(
    page.getByText('2 photos are in Paris in the rain'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Information' }).tap();
  const title = page.getByLabel('Title', { exact: true });
  await expect(title).toBeVisible();
  await fits('the information by finger');
  await title.fill('Rain');
  await title.press('Enter');
  await expect
    .poll(() => infoOf(page, 'kept-00028'))
    .toMatchObject({ title: 'Rain' });
  await close();

  await page.goto('/ko');
  await expect(ui(page).recent.locator('[data-photo]').first()).toBeAttached();
  if (isPhone) {
    await toPhotos(page);
    await page.getByRole('button', { name: '모음과 키워드' }).tap();
  }
  await expect(
    page
      .getByRole('navigation', { name: '사진이 들어 있는 곳' })
      .or(page.getByRole('complementary', { name: '정보' })),
  ).toBeVisible();
  await fits('beside the photos in Korean by finger');
}
