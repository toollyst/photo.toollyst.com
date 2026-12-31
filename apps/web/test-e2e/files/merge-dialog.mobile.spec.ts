import { test } from '../fixtures';
import { mergeByFinger } from './merge-dialog-finger';

test.use({ diskProfile: true });

test('shots are merged by a finger', async ({ page }) => {
  await mergeByFinger(page);
});
