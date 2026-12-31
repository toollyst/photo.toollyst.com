import { expect, test, ui } from '../fixtures';
import {
  drawn,
  openPixels,
  press,
  type Rgb,
  retouched,
  setLine,
  shownAt,
  takeRetouch,
} from './retouch';

/*
 * The photo's dust in black and white (docs/build/items/S-30.md): it shows
 * in the photo's place while a tool that mends it is in hand, and what is
 * healed there turns white.
 */

const SKY: [number, number] = [900, 600];
const DUST: [number, number] = [400, 220];
const sky = (x: number, y: number): Rgb => {
  const dust = (x - DUST[0]) ** 2 + (y - DUST[1]) ** 2 <= 16 ? 12 : 0;
  const light = y / 12 - dust;
  return [110 + light, 150 + light, 200 + light / 2];
};

test('dust shows black on white, is healed there, and goes white; the view ends with the tool', async ({
  page,
}) => {
  await openPixels(page, SKY, sky, 'sky.png');
  await takeRetouch(page, 'heal');
  await setLine(page, 'Brush size', 24);
  const { column } = ui(page);
  await column.locator('[data-show-spots]').click();
  const view = page.locator('canvas[data-spots="shown"]');
  await expect(view).toBeVisible();
  await page.mouse.move(2, 2);
  const [spot, even] = await shownAt(page, SKY, [DUST, [600, 400]]);
  expect(even[0]).toBeGreaterThan(230);
  expect(spot[0]).toBeLessThan(even[0] - 80);
  await press(page, SKY, DUST);
  await page.mouse.move(2, 2);
  await expect
    .poll(async () => (await shownAt(page, SKY, [DUST]))[0][0])
    .toBeGreaterThan(200);
  expect((await retouched(page)).map(({ kind }) => kind)).toEqual(['heal']);
  await drawn(page);
  // Fainter ones show at more.
  await setLine(page, 'Sensitivity', 95);
  await expect(view).toBeVisible();
  // Another of the tools keeps it; put down, it is over.
  await page.keyboard.press('s');
  await expect(view).toBeVisible();
  await page.keyboard.press('v');
  await expect(page.locator('canvas[data-spots]')).toHaveCount(0);
  await takeRetouch(page, 'heal');
  await expect(page.locator('canvas[data-spots]')).toHaveCount(0);
});
