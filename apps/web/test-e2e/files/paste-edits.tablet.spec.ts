import { expect, test } from '../fixtures';
import { pasteByFinger } from './paste-edits-finger';

test.use({ diskProfile: true });

test('one photo’s edits go on others by a finger', async ({ page }) => {
  await pasteByFinger(page);
  const strip = page.getByRole('navigation', { name: 'Open photos' });
  const together = strip.getByRole('button', {
    name: 'Change all open photos together',
  });
  await together.tap();
  await expect(together).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-together]')).toContainText(
    'Changes go to all 3 photos',
  );
});
