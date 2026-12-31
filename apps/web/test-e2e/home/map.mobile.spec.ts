import { test } from '../fixtures';
import { mapByFinger } from './map-finger';

test('the map by a finger', async ({ page }) => {
  await mapByFinger(page);
});
