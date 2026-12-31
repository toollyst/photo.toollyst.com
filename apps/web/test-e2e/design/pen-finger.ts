import type { Page } from '@playwright/test';
import { start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { areaStage, blank, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { editing, paths, waiting } from './pen';

/*
 * The pen and a path's points under a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-50.md): a line drawn, closed and its
 * points moved, with buttons for what ⇧ and ⌥ say.
 */

export const SIZE: XY = [600, 400];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;
/** What the tool in hand has, in a phone's row or in the column. */
export const own = (page: Page) => ui(page).editor.locator('[data-bar]').last();

/** Another tool of the same group, from the one in hand. */
export async function takeOther(
  page: Page,
  { on }: Awaited<ReturnType<typeof hand>>,
  name: string,
) {
  if (isPhone(page)) {
    await on(ui(page).editor.getByRole('button', { name: /^Tool: / }));
    await on(page.getByRole('menuitem', { name, exact: true }));
  } else await on(own(page).getByRole('button', { name, exact: true }));
  await expect(areaStage(page)).toBeVisible();
  await settle(page);
}

export function penByFinger() {
  test.beforeEach(async ({ page }) => {
    await start(page);
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await settle(page);
  });

  test('a finger draws a line, closes it, and moves its points', async ({
    page,
  }) => {
    const finger = await hand(page);
    const { tap, drag, on, touch, spot, lift } = finger;
    await on(
      ui(page).editor.getByRole('button', { name: 'Brush', exact: true }),
    );
    await takeOther(page, finger, 'Pen');
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);
    await expectFingerSized({
      options: own(page).locator('button:visible:not([style])'),
    });

    await tap([150, 100], [450, 100]);
    // What the finger hides is shown over it.
    await touch('touchStart', [await spot(450, 250)]);
    await touch('touchMove', [await spot(450, 280)]);
    await touch('touchMove', [await spot(450, 320)]);
    await expect(page.locator('[data-loupe]')).toBeVisible();
    await lift([await spot(450, 320)]);
    await expect(page.locator('[data-loupe]')).toHaveCount(0);
    expect(await waiting(page)).toBe(3);
    // Near the first point is on it.
    await tap([156, 104]);
    await expect.poll(async () => (await paths(page, SIZE)).length).toBe(1);
    const read = async () => (await paths(page, SIZE))[0].path[0];
    const drawn = await read();
    expect(drawn.closed).toBe(true);
    expect(drawn.points).toHaveLength(3);
    expect(drawn.points[2].out?.y).toBeCloseTo(320, -1);

    await takeOther(page, finger, 'Edit points');
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);
    await expectFingerSized({
      options: own(page).locator('button:visible:not([style])'),
    });
    await drag([
      [150, 100],
      [120, 60],
    ]);
    const moved = (await read()).points[0];
    expect(Math.hypot(moved.x - 120, moved.y - 60)).toBeLessThan(2);
    // Another besides it, by the button a finger has for ⇧.
    const points = editing(page);
    expect(await points.picked()).toBe(1);
    await on(own(page).getByRole('button', { name: 'Pick several' }));
    await tap([450, 100]);
    expect(await points.picked()).toBe(2);
    await on(own(page).locator('[data-point-deed="level"]'));
    await expect
      .poll(async () => {
        const [a, b] = (await read()).points;
        return Math.abs(a.y - b.y);
      })
      .toBeLessThan(0.5);
    await on(own(page).locator('[data-point-deed="delete"]'));
    // Two of three taken away leave nothing to draw: they stay.
    expect((await read()).points).toHaveLength(3);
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
    // By their keys: here it is the words that are looked at.
    for (const tool of ['p', 'Shift+P', 'a']) {
      await page.keyboard.press(tool);
      await expect(areaStage(page)).toBeVisible();
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, tool);
      expect(await wrappedLabels(page), tool).toEqual([]);
    }
  });
}
