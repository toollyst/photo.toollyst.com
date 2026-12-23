import { expect, openWithPicker, photo, test, ui } from './fixtures';

/*
 * A save that can't be made says why, and Export stays open to try again
 * (E-06): never "saved" for a file that isn't.
 */

test('Export says why a file was not saved, stays open, and saves the next time', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog', { name: 'Export', exact: true });
  await panel.getByRole('radio', { name: /^PNG/ }).click();
  const save = panel.getByRole('button', { name: 'Save…' });
  // The parts of a large file the browser had no room on the disk to keep.
  await page.evaluate(() => {
    const real = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = () => {
      HTMLAnchorElement.prototype.click = click;
      URL.createObjectURL = real;
      throw new DOMException('Not readable.', 'NotReadableError');
    };
  });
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
