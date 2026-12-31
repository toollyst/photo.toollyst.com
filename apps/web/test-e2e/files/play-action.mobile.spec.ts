import { test } from '../fixtures';
import { playByFinger } from './play-action-finger';

test.use({ diskProfile: true });

test('an action is recorded and played by a finger', async ({ page }) => {
  await playByFinger(
    page,
    async () => {
      await page.getByRole('button', { name: 'Adjust', exact: true }).tap();
      await page
        .getByRole('complementary', { name: 'Properties' })
        .getByRole('button', { name: 'More' })
        .tap();
    },
    'button',
  );
});
