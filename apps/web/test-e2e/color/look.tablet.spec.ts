import { test } from '../fixtures';
import { lookByFinger } from './look-finger';

// The photos' files are found again by their handles, which a private window
// of the browser the tests run in on GitHub can't read back: it goes down.
test.use({ diskProfile: true });

test('Home’s photos looked at large by a finger', async ({ page }) => {
  await lookByFinger(page);
});
