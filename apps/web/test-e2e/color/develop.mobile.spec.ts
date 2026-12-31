import { roomPhoto } from '../engine/develop';
import { expect, test } from '../fixtures';
import { closeValues, openValues } from '../screens/column';
import { expectEveryValue, GROUPS, numberOf, open } from './develop';
import { byFinger } from './develop-finger';

/* The develop panel in a phone's sheet. */

test.describe('a phone of 390 × 844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('every value once, in order, each on its layer, the histogram and exposure first', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    await open(page, roomPhoto());
    await openValues(page);
    await expect(numberOf(page, 'Exposure')).toBeInViewport({ ratio: 1 });
    await expectEveryValue(page, GROUPS);
    await closeValues(page);
  });
});

byFinger();
