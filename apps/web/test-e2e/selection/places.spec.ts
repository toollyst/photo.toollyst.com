import { openWithPicker, test } from '../fixtures';
import { scene } from '../screens/add-sheet';
import { everyPlace, PLACES, viewCheck } from './places';

everyPlace('in the column', { phone: false });

test.describe('a phone-wide window with a mouse', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test(`13. ${PLACES[13]}, behind the level`, async ({ page }) => {
    await page.goto('/');
    await openWithPicker(page, [scene()]);
    await viewCheck(page, true);
  });
});
