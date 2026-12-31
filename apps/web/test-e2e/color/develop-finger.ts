import { colorsAt, type Point } from '../engine/agent';
import { CARD, roomPhoto, spread, stepsOf, valuesOf } from '../engine/develop';
import { expect, test } from '../fixtures';
import { onPhoto, openValues } from '../screens/column';
import {
  dropper,
  loupe,
  loupeColor,
  numberOf,
  open,
  takeDropper,
} from './develop';

/*
 * The white balance dropper under a finger, for the tablet's and the
 * phone's tests: the loupe stands clear of the finger, and where it is let
 * go is what is read.
 */
export function byFinger() {
  test('the dropper reads where a finger lets go, its loupe clear of it', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, roomPhoto());
    await openValues(page);
    await takeDropper(page);
    await expect(dropper(page)).toBeVisible();
    const device = await page.context().newCDPSession(page);
    const touch = (type: string, points: { x: number; y: number }[]) =>
      device.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints: points,
      });
    const card: Point = [0.275, 0.375];
    const [from, to, top] = [
      await onPhoto(page, 0.8, 0.8),
      await onPhoto(page, ...card),
      await onPhoto(page, 0.5, 0.02),
    ];
    /** The loupe's box holds no point of the finger, and is on the screen. */
    const clearOf = async (finger: { x: number; y: number }) => {
      const box = await loupe(page).boundingBox();
      const window = page.viewportSize();
      if (!box || !window) throw new Error('no loupe');
      const nearest = {
        x: Math.min(Math.max(finger.x, box.x), box.x + box.width),
        y: Math.min(Math.max(finger.y, box.y), box.y + box.height),
      };
      const far = Math.hypot(nearest.x - finger.x, nearest.y - finger.y);
      expect(far, JSON.stringify({ finger, box })).toBeGreaterThanOrEqual(32);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(window.width);
      expect(box.y + box.height).toBeLessThanOrEqual(window.height);
    };

    // A second finger: a pinch, which picks nothing.
    await touch('touchStart', [from]);
    await expect(loupe(page)).toBeVisible();
    await clearOf(from);
    await touch('touchStart', [from, { x: from.x - 60, y: from.y - 60 }]);
    await touch('touchEnd', []);
    await expect(loupe(page)).toHaveCount(0);
    expect(await stepsOf(page)).toEqual([]);
    await expect(dropper(page)).toBeVisible();

    await touch('touchStart', [from]);
    await touch('touchMove', [top]);
    await clearOf(top);
    for (const share of [0.3, 0.6, 1]) {
      await touch('touchMove', [
        {
          x: top.x + (to.x - top.x) * share,
          y: top.y + (to.y - top.y) * share,
        },
      ]);
    }
    await clearOf(to);
    await expect.poll(() => loupeColor(page)).toEqual([...CARD]);
    await touch('touchEnd', []);
    await expect(dropper(page)).toHaveCount(0);
    await expect
      .poll(async () =>
        Number((await valuesOf(page, 'layer:adjust'))?.temperature),
      )
      .toBeLessThan(-25);
    const [gray] = await colorsAt(page, [card]);
    expect(spread(gray)).toBeLessThanOrEqual(3);
    await openValues(page);
    await expect(numberOf(page, 'Temperature')).not.toHaveValue('0');
  });
}
