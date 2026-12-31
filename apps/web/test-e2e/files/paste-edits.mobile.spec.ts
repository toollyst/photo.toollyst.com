import { expect, test } from '../fixtures';
import { pasteByFinger } from './paste-edits-finger';

test.use({ diskProfile: true });

test('one photo’s edits go on others by a finger', async ({ page }) => {
  await pasteByFinger(page);
  await page.getByRole('button', { name: 'Adjust', exact: true }).tap();
  const sheet = page.getByRole('complementary', {
    name: 'Properties',
  });
  await sheet.getByRole('button', { name: 'More' }).tap();
  await page
    .getByRole('button', { name: 'Change all open photos together' })
    .tap();
  await expect(page.locator('[data-together]')).toContainText(
    'Changes go to all 3 photos',
  );
});
