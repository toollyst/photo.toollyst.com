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
import { retouched } from '../retouch/retouch';
import { openValues } from '../screens/column';
import { blank } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { withPath } from './pen';
import { own, SIZE, takeOther } from './pen-finger';

/*
 * A line's width pulled with a finger, its outline and the path commands,
 * for the tablet's and the phone's tests (docs/build/items/S-53.md).
 */

/** A straight line 100–500 px across at 200 px, 20 px wide. */
const LINE = {
  path: [
    {
      closed: false,
      points: [
        { x: 0, y: 0.5 },
        { x: 1, y: 0.5 },
      ],
    },
  ],
  placement: { x: 1 / 6, y: 0.25, width: 2 / 3, height: 0.5, rotation: 0 },
  fill: 'transparent',
  stroke: '#cc0000',
  strokeWidth: 5,
};

export function widthByFinger() {
  test('a finger pulls a line wider, and its values are in reach', async ({
    page,
  }) => {
    await stubPaper(page);
    await start(page);
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    const id = await withPath(page, LINE);
    await settle(page);
    const finger = await hand(page);
    const { touch, on, spot, lift } = finger;
    await on(
      // Its values have a group of that name too.
      ui(page)
        .editor.getByRole('button', { name: 'Brush', exact: true })
        .first(),
    );
    await takeOther(page, finger, 'Line width');
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);
    await touch('touchStart', [await spot(300, 192)]);
    for (const y of [180, 170, 160]) {
      await touch('touchMove', [await spot(300, y)]);
    }
    await expect(page.locator('[data-loupe]')).toBeVisible();
    await lift([await spot(300, 160)]);
    const points = async () => {
      const layer = (await retouched(page)).find((each) => each.id === id);
      return (layer?.values.widthPoints ?? []) as {
        at: number;
        width: number;
      }[];
    };
    await expect.poll(async () => (await points()).length).toBe(3);
    const [, wide] = await points();
    expect(wide.at).toBeCloseTo(50, -1);
    expect(wide.width).toBeGreaterThan(300);
    await expectFingerSized({
      options: own(page).locator('button:visible:not([style])'),
    });
    await on(own(page).getByRole('button', { name: 'Remove place' }));
    await expect.poll(points).toEqual([]);
  });

  test('in Korean the outline, the width and what a path command asks stand in one line', async ({
    page,
  }) => {
    await stubPaper(page);
    await start(page, '/ko');
    await blank(page, ...SIZE);
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await withPath(page, LINE);
    const fits = async (where: string) => {
      await settle(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, where);
      expect(await wrappedLabels(page), where).toEqual([]);
    };
    const column = await openValues(page);
    const outline = column.locator('[data-outline]');
    await expect(outline).toBeVisible();
    await fits('outline');
    await expectFingerSized({
      outline: outline.locator('button:visible:not([style])'),
    });
    for (const id of ['offset-path', 'simplify-path', 'stroke-path']) {
      await column.locator(`[data-feature="${id}"]`).click();
      await expect(column.locator('[data-value]').first()).toBeVisible();
      await fits(id);
      await column.getByRole('button', { name: '뒤로', exact: true }).click();
      await expect(outline).toBeVisible();
    }
  });
}
