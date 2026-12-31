import { roomPhoto } from '../engine/develop';
import { expect, test } from '../fixtures';
import { openValues } from '../screens/column';
import { numberOf, open } from './develop';
import { histogramOf } from './histogram';
import { tonesByFinger } from './tones-finger';

/* The histogram, levels and the curve in a phone's sheet. */

test.use({ viewport: { width: 390, height: 844 } });

test('the sheet opens on the histogram, with exposure in view under it', async ({
  page,
}) => {
  await page.goto('/');
  await open(page, roomPhoto());
  await openValues(page);
  await expect(histogramOf(page)).toBeInViewport({ ratio: 1 });
  await expect(numberOf(page, 'Exposure')).toBeInViewport({ ratio: 1 });
});

tonesByFinger();
