import { test } from './fixtures';
import { lookByFinger } from './look-finger';

test('Home’s photos looked at large by a finger', async ({ page }) => {
  await lookByFinger(page);
});
