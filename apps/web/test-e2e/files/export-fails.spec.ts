import type { Locator, Page } from '@playwright/test';

import { expect, openWithPicker, photo, test, ui } from '../fixtures';

/*
 * A save that can't be made says why, and Export stays open to try again
 * (E-06): never "saved" for a file that isn't.
 */

/** The next save fails: the browser had no room on the disk for the file's parts. */
const failNextSave = (page: Page) =>
  page.evaluate(() => {
    const real = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = () => {
      HTMLAnchorElement.prototype.click = click;
      URL.createObjectURL = real;
      throw new DOMException('Not readable.', 'NotReadableError');
    };
  });

test('Export says why a file was not saved, stays open, and saves the next time', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog', { name: 'Export', exact: true });
  await panel.getByRole('radio', { name: /^PNG/ }).click();
  const save = panel.getByRole('button', { name: 'Save…' });
  await failNextSave(page);
  await save.click();
  await expect(page.getByText('Couldn’t export the photo')).toBeVisible();
  await expect(
    page.getByText('There is not enough room left on the disk.'),
  ).toBeVisible();
  await expect(panel).toBeVisible();
  await expect(save).toBeEnabled();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    save.click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  await expect(panel).toHaveCount(0);
});

/** Whether what is at the middle of each of these is the thing itself: nothing covers it. */
const uncovered = (...things: Locator[]) =>
  Promise.all(
    things.map((thing) =>
      thing.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const at = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        return element.contains(at);
      }),
    ),
  );

// A phone, and the narrowest the Mac app's window gets.
for (const [width, height] of [
  [412, 839],
  [360, 640],
]) {
  test(`in a window ${width} px wide, why is said over the Export sheet, and Save is still there`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', 640, 400)]);
    await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
    const panel = page.getByRole('dialog', { name: 'Export', exact: true });
    await panel.getByRole('radio', { name: /^PNG/ }).click();
    const save = panel.getByRole('button', { name: 'Save…' });
    await failNextSave(page);
    await save.click();
    const title = page.getByText('Couldn’t export the photo');
    const why = page.getByText('There is not enough room left on the disk.');
    // Polled: the toast slides in.
    await expect
      .poll(() => uncovered(title, why, save))
      .toEqual([true, true, true]);
    // Put away on its own, the sheet left as it is.
    await page
      .locator('[data-slot="toast"]')
      .filter({ has: title })
      .locator('[data-slot="toast-close"]')
      .click();
    await expect(title).toHaveCount(0);
    await expect(panel).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      save.click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.png$/);
  });
}
