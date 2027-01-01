import { test } from '../fixtures';
import { ENGLISH, KOREAN, manyByFinger } from './many-finger';

test('what is done to many photos, by a finger', async ({ page }) => {
  await manyByFinger(page, { words: ENGLISH });
});

test('and in Korean, in the dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await manyByFinger(page, { path: '/ko', words: KOREAN });
});
