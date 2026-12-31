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
import { blank } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { paths } from './pen';
import { own, SIZE, takeOther } from './pen-finger';

/*
 * The pencil and the path eraser under a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-51.md).
 */

export function handPathsByFinger() {
  test.beforeEach(async ({ page }) => {
    await stubPaper(page);
    await start(page);
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await settle(page);
  });

  test('a finger draws a line, paints a shape, and rubs through both', async ({
    page,
  }) => {
    const finger = await hand(page);
    const { drag, on, touch, spot, lift } = finger;
    await on(
      ui(page).editor.getByRole('button', { name: 'Brush', exact: true }),
    );
    await takeOther(page, finger, 'Pencil');
    const fits = async () => {
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page);
      expect(await wrappedLabels(page)).toEqual([]);
      await expectFingerSized({
        options: own(page).locator('button:visible:not([style])'),
      });
    };
    await fits();
    await touch('touchStart', [await spot(100, 100)]);
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', [await spot(100 + i * 40, 100 + i * 4)]);
    }
    await expect(page.locator('[data-loupe]')).toBeVisible();
    await expect(page.locator('[data-ink]')).toBeAttached();
    await lift([await spot(500, 140)]);
    await expect.poll(async () => (await paths(page, SIZE)).length).toBe(1);

    await on(own(page).locator('[data-way="blob"]'));
    await drag([
      [150, 280],
      [450, 280],
    ]);
    await expect.poll(async () => (await paths(page, SIZE)).length).toBe(2);
    expect((await paths(page, SIZE))[1].path[0].closed).toBe(true);

    await takeOther(page, finger, 'Path eraser');
    await fits();
    // The shape is selected: it alone is cut.
    await drag([
      [300, 60],
      [300, 340],
    ]);
    await expect
      .poll(async () =>
        (await paths(page, SIZE)).map(({ path }) => path.length),
      )
      .toEqual([1, 2]);
  });

  test('in Korean every word of the options stands in one line', async ({
    page,
  }) => {
    await start(page, '/ko');
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    for (const tool of ['n', 'Shift+E']) {
      await page.keyboard.press(tool);
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, tool);
      expect(await wrappedLabels(page), tool).toEqual([]);
    }
  });
}
