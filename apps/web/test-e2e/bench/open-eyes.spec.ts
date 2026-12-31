import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import {
  type Drawn,
  eyeAt,
  picture,
  showPhoto,
  startWithEyes,
} from '../retouch/eyes';
import type { Rgb } from '../retouch/retouch';
import { onScreen, type XY } from '../selection/area-draw';
import { idle } from './bending';

/*
 * How long the open eyes of another photo take to be on a face, both photos
 * 24 MP (docs/build/items/N-04.md). The models are stand-ins: how long they
 * look isn't told here. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/open-eyes --project=bench
 */

const SIZE: XY = [6000, 4000];
const IRIS: Rgb[] = [
  [30, 90, 40],
  [90, 40, 20],
];
const BLINKED: Drawn[] = [
  { who: 'ann', x: 0.3, y: 0.5, size: 0.12, closed: true },
  { who: 'bo', x: 0.72, y: 0.5, size: 0.12 },
];

test('the eyes of another photo, both 24 MP', async ({ page }) => {
  test.setTimeout(400_000);
  await startWithEyes(page);
  await openWithPicker(page, [
    picture('both.png', BLINKED, SIZE),
    ...[0.13, 0.11].map((size, i) =>
      picture(
        `ann ${i}.png`,
        [{ who: 'ann', x: 0.5, y: 0.45, size, iris: IRIS[i] }],
        SIZE,
      ),
    ),
  ]);
  await showPhoto(page, 'both.png');
  await page.keyboard.press('ControlOrMeta+Shift+x');
  await ui(page).column.locator('[data-group-tool="faces"]').click();
  await expect(page.locator('[data-pick-person]')).toHaveCount(2, {
    timeout: 120_000,
  });
  await page.locator('[data-pick-person="0"]').click();
  const choices = ui(page).column.locator('[data-eyes-from]');
  await expect(choices).toHaveCount(2, { timeout: 120_000 });
  await idle(page);
  await page.waitForTimeout(1500);
  const [x, y] = await onScreen(page, SIZE, [
    eyeAt(BLINKED[0], 'left')[0] * SIZE[0],
    eyeAt(BLINKED[0], 'left')[1] * SIZE[1],
  ]);
  const eye = async () =>
    (
      await page.screenshot({
        clip: { x: x - 6, y: y - 4, width: 12, height: 8 },
      })
    ).toString('base64');
  for (let i = 0; i < 4; i++) {
    const was = await eye();
    const from = Date.now();
    await choices.nth(i % 2).click();
    while ((await eye()) === was)
      expect(Date.now() - from).toBeLessThan(60_000);
    const seen = Date.now() - from;
    await idle(page);
    console.info(
      `N-04 eyes seen in ${seen} ms, the photo drawn whole in ${Date.now() - from} ms`,
    );
  }
});
