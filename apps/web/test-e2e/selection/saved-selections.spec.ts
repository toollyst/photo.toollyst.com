import type { Page } from '@playwright/test';

import { addLayer, box, call, newCanvas, start } from '../engine/agent';
import { expect, expectNoCutText, settle, test } from '../fixtures';
import { column, openFeature, selectBand, selectPhoto } from '../text/versions';

/* Selections kept by name, and those the photo's light makes (docs/build/items/S-72.md). */

/** Black, its right half white. */
async function halves(page: Page, path = '/') {
  await start(page, path);
  await newCanvas(page, 400, 200, '#000000', 'Halves');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.5, 0, 0.5, 1),
  });
  await page.keyboard.press('Escape');
}

const saved = (page: Page) =>
  column(page).getByRole('region', { name: 'Saved selections' });
const rows = (page: Page) => saved(page).locator('[data-saved]');
const pick = (page: Page, name: string) =>
  saved(page).getByRole('button', { name, exact: true });

/** How much of the picture is selected, 0–1. */
const share = async (page: Page) => {
  const { selection } = await call(
    page,
    'measure',
    { photoId: null, line: null, selection: true },
    'ask',
  );
  return (selection as { area: number }).area / (400 * 200);
};

test('kept, let go of and selected again; another added, taken and crossed by the keys held', async ({
  page,
}) => {
  await halves(page);
  await selectBand(page, 0, 0.5);
  await column(page).locator('[data-feature="save-selection"]').click();
  await expect(rows(page)).toHaveCount(1);
  await rows(page)
    .getByRole('button', { name: /^More about/ })
    .click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  // The menu gives the keyboard over as it closes.
  await expect(page.locator('input:focus')).toBeVisible();
  await page.keyboard.type('Left');
  await page.keyboard.press('Enter');
  await selectBand(page, 0.25, 0.5);
  await saved(page)
    .getByRole('button', { name: 'Keep what is selected' })
    .click();
  // The menu gives the keyboard over as it closes.
  await expect(page.locator('input:focus')).toBeVisible();
  await page.keyboard.type('Middle');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(2);

  await pick(page, 'Left').click();
  await expect.poll(() => share(page)).toBeCloseTo(0.5, 1);
  await pick(page, 'Middle').click({ modifiers: ['Shift'] });
  await expect.poll(() => share(page)).toBeCloseTo(0.75, 1);
  await pick(page, 'Left').click({ modifiers: ['Alt'] });
  await expect.poll(() => share(page)).toBeCloseTo(0.25, 1);
  await pick(page, 'Left').click();
  await pick(page, 'Middle').click({ modifiers: ['Shift', 'Alt'] });
  await expect.poll(() => share(page)).toBeCloseTo(0.25, 1);

  // By the photo's light: its white half, and then two of them made one.
  await pick(page, 'How light it is').click();
  await expect.poll(() => share(page)).toBeCloseTo(0.5, 1);
  await saved(page).getByRole('button', { name: 'Mix two into one' }).click();
  await saved(page)
    .getByRole('combobox', { name: 'The second' })
    .selectOption({ label: 'Middle' });
  await saved(page).getByRole('button', { name: 'Keep it' }).click();
  // The menu gives the keyboard over as it closes.
  await expect(page.locator('input:focus')).toBeVisible();
  await page.keyboard.type('Light in the middle');
  await page.keyboard.press('Enter');
  await pick(page, 'Light in the middle').click();
  await expect.poll(() => share(page)).toBeCloseTo(0.25, 1);

  await rows(page)
    .first()
    .getByRole('button', { name: 'More about Left' })
    .click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(rows(page)).toHaveCount(2);
});

test('in Korean nothing of it is cut', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await halves(page, '/ko');
  await selectBand(page, 0, 0.5);
  await column(page).locator('[data-feature="save-selection"]').click();
  await page.getByRole('button', { name: '둘을 섞어 하나로' }).click();
  await settle(page);
  await expectNoCutText(page);
});

test('with nothing selected it says how, and the photo’s own are there', async ({
  page,
}) => {
  await halves(page);
  await selectPhoto(page);
  await openFeature(page, 'saved-selections');
  await expect(
    saved(page).getByRole('button', { name: 'Keep what is selected' }),
  ).toBeDisabled();
  await expect(saved(page)).toContainText('Select a part of the photo');
  await pick(page, 'How red it is').click();
  await expect.poll(() => share(page)).toBeCloseTo(0.5, 1);
});
