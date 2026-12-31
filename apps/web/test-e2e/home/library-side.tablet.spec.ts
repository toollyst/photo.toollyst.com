import { test } from '../fixtures';
import { sidesByFinger } from './library-side-finger';

test('what Home’s photos are in, and what is said of them, by a finger', async ({
  page,
}) => {
  await sidesByFinger(page, false);
});
