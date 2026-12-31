import { test } from '../fixtures';
import { byFinger } from './library-finger';

test('Home’s photos by a finger', async ({ page }) => {
  await byFinger(page);
});
