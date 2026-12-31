import { start } from '../engine/agent';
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
import { openValues } from '../screens/column';
import { blank, onScreen } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { lit, parts, shapesNow, withShapes } from './build-shapes';
import { own, SIZE, takeOther } from './pen-finger';

/*
 * Shapes built with a finger, for the tablet's and the phone's tests
 * (docs/build/items/S-52.md): the canvas is half as large as a mouse's.
 */

export function buildByFinger() {
  test('a finger joins parts, takes one away, cuts, and draws a grid', async ({
    page,
  }) => {
    await stubPaper(page);
    await start(page);
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await withShapes(page);
    const finger = await hand(page);
    const { drag, tap, on, touch, spot, lift } = finger;
    await on(
      ui(page).editor.getByRole('button', { name: 'Brush', exact: true }),
    );
    const fits = async () => {
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page);
      expect(await wrappedLabels(page)).toEqual([]);
      await expectFingerSized({
        options: own(page).locator('button:visible:not([style])'),
      });
    };
    await takeOther(page, finger, 'Shape builder');
    await fits();
    await expect(parts(page)).toHaveAttribute('data-parts', '4');
    // From the red alone into both: lit under the finger, one as it is lifted.
    await touch('touchStart', [await spot(150, 200)]);
    for (let i = 1; i <= 5; i++) {
      await touch('touchMove', [await spot(150 + i * 20, 200)]);
    }
    await expect(lit(page)).toBeAttached();
    await expect(page.locator('[data-loupe]')).toBeVisible();
    await lift([await spot(250, 200)]);
    await expect
      .poll(async () => (await shapesNow(page)).map(({ kind }) => kind))
      .toEqual(['path', 'path', 'shape']);

    await on(own(page).locator('[data-way="take"]'));
    await expect(parts(page)).toBeAttached();
    await tap([500, 200]);
    await expect.poll(async () => (await shapesNow(page)).length).toBe(2);

    await on(own(page).locator('[data-way="cut"]'));
    await drag([
      [60, 200],
      [440, 200],
    ]);
    await expect.poll(async () => (await shapesNow(page)).length).toBe(4);

    await takeOther(page, finger, 'Lines and grids');
    await fits();
    await on(own(page).locator('[data-way="grid"]'));
    await drag([
      [60, 60],
      [540, 340],
    ]);
    await expect.poll(async () => (await shapesNow(page)).length).toBe(5);
    await settle(page);
  });

  test('in Korean every word of the tools and of combining stands in one line', async ({
    page,
  }) => {
    await stubPaper(page);
    await start(page, '/ko');
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await withShapes(page);
    const fits = async (where: string) => {
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, where);
      expect(await wrappedLabels(page), where).toEqual([]);
    };
    await page.keyboard.press('Shift+B');
    for (const way of ['join', 'take', 'cut', 'front']) {
      await own(page).locator(`[data-way="${way}"]`).click();
      await fits(way);
    }
    await page.keyboard.press('v');
    for (const [x, modifiers] of [
      [150, []],
      [350, ['Shift' as const]],
    ] as const) {
      const [left, top] = await onScreen(page, SIZE, [x, 200]);
      for (const key of modifiers) await page.keyboard.down(key);
      await page.mouse.click(left, top);
      for (const key of modifiers) await page.keyboard.up(key);
    }
    await openValues(page);
    await expect(ui(page).column.locator('[data-combine]')).toHaveCount(10);
    await fits('several picked');
    await expectFingerSized({
      combine: ui(page).column.locator('[data-combine]'),
    });
  });
}
