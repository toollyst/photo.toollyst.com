import { colorsAt, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  stubPaper,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { blank } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import {
  BARE,
  kinds,
  lit,
  rgb,
  share,
  spaces,
  withLines,
} from './paint-bucket';
import { own, SIZE, takeOther } from './pen-finger';

/*
 * A drawing's spaces painted with a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-55.md): the canvas is half as large as
 * a mouse's.
 */

const ORANGE = '#ff8800';

export function bucketByFinger() {
  test('a finger paints the spaces it goes across, and a line', async ({
    page,
  }) => {
    await stubPaper(page);
    await start(page);
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await withLines(page);
    const finger = await hand(page);
    const { tap, on, touch, spot, lift } = finger;
    await on(
      ui(page).editor.getByRole('button', { name: 'Brush', exact: true }),
    );
    await takeOther(page, finger, 'Paint bucket');
    await expect(spaces(page)).toHaveAttribute('data-bucket', '4');
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);
    await expectFingerSized({
      options: own(page).locator('button:visible:not([style])'),
    });
    // The color comes first in a phone's row; on a gray canvas it is no gray.
    await expect(own(page).locator('[data-color]').first()).toHaveAttribute(
      'data-color',
      ORANGE,
    );
    await touch('touchStart', [await spot(200, 150)]);
    for (let i = 1; i <= 5; i++) {
      await touch('touchMove', [await spot(200 + i * 40, 150)]);
    }
    await expect(page.locator('[data-loupe]')).toBeVisible();
    await lift([await spot(400, 150)]);
    const at = share([
      [400, 300],
      [800, 300],
      [400, 500],
    ]);
    await expect
      .poll(() => colorsAt(page, at))
      .toEqual([rgb(ORANGE), rgb(ORANGE), BARE]);
    expect(await kinds(page)).toEqual(['live-paint']);
    // Within a finger's reach of the line, not on it.
    await on(own(page).locator('[data-way="line"]'));
    await tap([200, 206]);
    await settle(page);
    await expect(lit(page)).toHaveCount(0);
  });

  test('in Korean every word of the bucket stands in one line', async ({
    page,
  }) => {
    await stubPaper(page);
    await start(page, '/ko');
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await withLines(page);
    await page.keyboard.press('Shift+K');
    await expect(spaces(page)).toHaveAttribute('data-bucket', '4');
    for (const way of ['line', 'clear', 'space']) {
      await own(page).locator(`[data-way="${way}"]`).click();
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, way);
      expect(await wrappedLabels(page), way).toEqual([]);
    }
  });
}
