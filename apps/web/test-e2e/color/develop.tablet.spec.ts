import { roomPhoto } from '../engine/develop';
import { test } from '../fixtures';
import { openValues } from '../screens/column';
import { expectEveryValue, GROUPS, open } from './develop';
import { byFinger } from './develop-finger';

/* The develop panel under an upright tablet's photo, two by two. */

test('every value once, in order, each on its layer', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await open(page, roomPhoto());
  await openValues(page);
  await expectEveryValue(page, GROUPS);
});

byFinger();
