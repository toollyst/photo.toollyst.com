import type { Page } from '@playwright/test';

import { call, near } from '../engine/agent';
import { expect, settle, test } from '../fixtures';
import { undos } from '../masks/mask';
import { bar, column, seen, spotOn, twoRects } from './spot-print';

/* Inks of their own by hand: made, named, laid over, and seen on their plates (docs/build/items/N-21.md). */

const press = (page: Page, name: string) =>
  bar(page).getByRole('button', { name, exact: true }).click();

/** The swatches, with nothing selected. */
async function swatches(page: Page) {
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await settle(page);
  await column(page).locator('[data-feature="swatches"]').click();
}

test('a swatch is an ink of its own by a switch: named, and at another tint', async ({
  page,
}) => {
  await twoRects(page, 'Brand');
  await swatches(page);
  const before = await undos(page);
  const made = await spotOn(page, 'Brand');
  expect(await undos(page)).toBe(before + 1);
  const ink = made.getByRole('textbox', { name: 'Ink name' });
  await expect(ink).toHaveValue('Brand');
  await ink.fill('Brand 200 C');
  await ink.press('Enter');
  await made.getByRole('button', { name: 'Add a tint' }).click();
  await expect(
    column(page).getByRole('button', { name: 'Brand 200 C 50%' }),
  ).toHaveAttribute('aria-pressed', 'true');
  const amount = column(page).getByRole('textbox', { name: 'Amount of ink' });
  await expect(amount).toHaveValue('50');
  await amount.fill('20');
  await amount.press('Enter');
  const { library } = (await call(page, 'get_photo', {
    photoId: null,
    detail: null,
  })) as { library: { swatches: { ink?: { name: string; tint: number } }[] } };
  expect(library.swatches.map(({ ink }) => [ink?.name, ink?.tint])).toEqual([
    ['Brand 200 C', 100],
    ['Brand 200 C', 20],
  ]);
});

test('its plate is seen beside the press’s four, on its own, and laid over what is under it', async ({
  page,
}) => {
  const { over } = await twoRects(page, 'Brand');
  await swatches(page);
  await spotOn(page, 'Brand');
  await page.keyboard.press('Shift+y');
  // All together it looks as it did; red as the ink is, not as the four make it.
  await expect
    .poll(async () => near((await seen(page)).under, [200, 16, 47], 4))
    .toBe(true);

  await press(page, 'Inks');
  // Without its plate there is paper where it was cut out.
  await press(page, 'Brand');
  await expect
    .poll(async () => {
      const { over, under, blue } = await seen(page);
      return (
        near(over, [255, 255, 255], 6) &&
        near(under, [255, 255, 255], 6) &&
        blue[2] > blue[0] + 60
      );
    })
    .toBe(true);
  // Alone it is as its film: black where there is ink.
  await press(page, 'Brand');
  for (const ink of ['Cyan', 'Magenta', 'Yellow', 'Black']) {
    await press(page, ink);
  }
  await expect
    .poll(async () => {
      const { over, under, blue, paper } = await seen(page);
      return [over, under, blue, paper].map(([r]) => Math.round(r / 255));
    })
    .toEqual([0, 0, 1, 1]);
  // The last one stays.
  await press(page, 'Brand');
  await expect(
    bar(page).getByRole('button', { name: 'Brand', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  // Laid over the blue, the blue is under it.
  await call(page, 'select', { photoId: null, id: over, same: null });
  await settle(page);
  await column(page).getByRole('button', { name: 'More' }).first().click();
  await page.getByRole('menuitem', { name: 'Overprint' }).click();
  await press(page, 'Cyan');
  await press(page, 'Brand');
  await expect
    .poll(async () => {
      const { over, under, blue } = await seen(page);
      return near(over, blue, 4) && over[0] < 120 && under[0] > 250;
    })
    .toBe(true);
  // Both are in the ink counted together.
  await press(page, 'Ink total');
  await expect(bar(page).locator('[data-print-total]')).toContainText(
    /Up to 2\d\d%/,
  );
});

test('the ink under the mouse says it too', async ({ page }) => {
  await twoRects(page, 'Brand');
  await swatches(page);
  await spotOn(page, 'Brand');
  await page.keyboard.press('Shift+y');
  await expect(bar(page)).toBeVisible();
  const photo = await page.locator('[data-photo-shown]').boundingBox();
  if (!photo) throw new Error('no photo');
  await page.mouse.move(
    photo.x + photo.width * 0.25,
    photo.y + photo.height * 0.75,
  );
  await expect(bar(page).locator('[data-ink-under]')).toContainText(
    /C0.*Brand 100.*100%/,
  );
});

test('the photo is kept to the dots the press holds, one undo, and a shape cuts its files out', async ({
  page,
}) => {
  const { over } = await twoRects(page, 'Brand');
  await page.keyboard.press('Shift+y');
  await bar(page)
    .getByRole('button', { name: /^Printed on/ })
    .click();
  await page.getByRole('button', { name: 'More' }).last().click();
  const dot = page.getByRole('textbox', { name: 'Lightest dot' });
  await expect(dot).toHaveValue('3');
  await dot.fill('10');
  await dot.press('Enter');
  const before = await undos(page);
  await page
    .getByRole('button', { name: 'Keep whites and blacks to them' })
    .click();
  await expect.poll(() => undos(page)).toBe(before + 1);
  await page.keyboard.press('Escape');
  await settle(page);
  // Paper is a light gray now: a dot of a tenth.
  const { paper } = await seen(page);
  expect(paper[0]).toBeGreaterThan(205);
  expect(paper[0]).toBeLessThan(245);

  await call(page, 'select', { photoId: null, id: over, same: null });
  await settle(page);
  const menu = async (name: string) => {
    await column(page).getByRole('button', { name: 'More' }).first().click();
    await page.getByRole('menuitem', { name }).click();
  };
  await menu('Files cut out by it');
  await expect.poll(() => undos(page)).toBe(before + 2);
  await column(page).getByRole('button', { name: 'More' }).first().click();
  await expect(
    page.getByRole('menuitem', { name: 'Files not cut by it' }),
  ).toBeVisible();
});
