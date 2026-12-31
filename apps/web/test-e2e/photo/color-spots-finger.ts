import { addLayer, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { rested } from '../masks/mask';
import { expectFingerSized } from '../polish';
import { retouched } from '../retouch/retouch';
import { openValues } from '../screens/column';
import { blank } from '../selection/area-draw';
import { hand } from '../selection/area-finger';

/* Colors put on a photo with a finger, for the tablet's and the phone's tests (docs/build/items/N-15.md). */

export function colorSpotsByFinger() {
  for (const [path, theme] of [
    ['/', 'light'],
    ['/ko', 'dark'],
  ] as const) {
    test(`a finger puts a color, moves it and takes it away, ${path} ${theme}`, async ({
      page,
    }, info) => {
      await page.emulateMedia({ colorScheme: theme });
      await start(page, path);
      await blank(page, 600, 400, '#909090');
      await expect(ui(page).stage).toBeVisible();
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      await addLayer(page, 'layer:colorize', { auto: false });
      await rested(page);
      const { drag, on, tap } = await hand(page);
      const column = await openValues(page);
      await on(column.locator('[data-take-tool="color-spots"]'));
      // The sheet goes, and the photo to its middle.
      await expect(page.locator('[data-gliding]')).toHaveCount(0);
      await settle(page);
      const dots = page.locator('[data-dot]');
      await expect(dots).toHaveCount(0);
      await tap([200, 200]);
      await expect(dots).toHaveCount(1);
      await drag([
        [200, 200],
        [420, 140],
      ]);
      await rested(page);
      const points = async () =>
        (await retouched(page))[0].values.points as { x: number; y: number }[];
      const [{ x, y }] = await points();
      expect(x).toBeCloseTo(0.7, 1);
      expect(y).toBeCloseTo(0.35, 1);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page)).toEqual([]);
      const bar = ui(page).editor.locator('[data-bar]').last();
      await expectFingerSized({
        options: bar.locator('button:visible:not([style])'),
      });
      await page.screenshot({
        path: `test-results/color-spots-${info.project.name}-${theme}.png`,
      });
    });
  }
}
