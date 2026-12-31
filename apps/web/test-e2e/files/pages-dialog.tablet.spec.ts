import { test } from '../fixtures';
import { pagesByFinger } from './pages-dialog-finger';

test.use({ diskProfile: true });

test('photos are made into pages by a finger, a book saved', async ({
  page,
}) => {
  await pagesByFinger(page);
});
