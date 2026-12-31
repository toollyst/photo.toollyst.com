import type { Page } from '@playwright/test';
import { valuesOf } from '../engine/develop';
import { expect, settle, test } from '../fixtures';
import { expectFingerSized } from '../polish';
import { onPhoto, openGroup } from '../screens/column';
import {
  FIELDS,
  fields,
  gradingOf,
  middleOf,
  mixerOf,
  onWheel,
  pointDropper,
  pointsOf,
  pull,
  takePull,
  wheelOf,
} from './color';
import { loupe, open } from './develop';

/*
 * The photo's color under a finger, for the tablet's and the phone's tests
 * (docs/build/items/S-12.md): a color dragged and picked on the photo, and
 * the wheel.
 */

type Spot = { x: number; y: number };

async function fingerOn(page: Page) {
  const device = await page.context().newCDPSession(page);
  const touch = (type: string, touchPoints: Spot[]) =>
    device.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints,
    });
  return {
    touch,
    async drag(from: Spot, to: Spot, { up = true } = {}) {
      await touch('touchStart', [from]);
      for (const share of [0.1, 0.25, 0.5, 0.75, 1]) {
        await touch('touchMove', [
          {
            x: from.x + (to.x - from.x) * share,
            y: from.y + (to.y - from.y) * share,
          },
        ]);
      }
      if (up) await touch('touchEnd', []);
    },
  };
}

export function colorByFinger() {
  test('a finger drags a color of the photo, its values in view with it', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, fields());
    await openGroup(page, 'Color mixer');
    const swatches = mixerOf(page).getByRole('group', {
      name: 'Color of the mixer',
    });
    const blue = swatches.locator('[data-band="blue"] button');
    // Room for a finger on each, and none of it another's.
    const centers = await Promise.all(
      (await swatches.getByRole('button').all()).map(middleOf),
    );
    expect(centers).toHaveLength(8);
    for (const [i, a] of centers.entries()) {
      for (const b of centers.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(43.9);
      }
    }
    await takePull(page);
    const { drag, touch } = await fingerOn(page);
    const at = await onPhoto(page, ...FIELDS.blue.at);
    await drag(at, { x: at.x, y: at.y - 30 }, { up: false });
    await expect(blue).toHaveAttribute('aria-pressed', 'true');
    await expect(
      mixerOf(page).getByRole('spinbutton', { name: 'Blue saturation' }),
    ).toHaveValue('30');
    await touch('touchEnd', []);
    expect(await valuesOf(page, 'layer:mixer')).toEqual({ blueSaturation: 30 });
    // A second finger is a pinch: what the first did is put back.
    const sky = await onPhoto(page, ...FIELDS.sky.at);
    await touch('touchStart', [sky]);
    await touch('touchMove', [{ x: sky.x, y: sky.y - 20 }]);
    await expect
      .poll(async () => (await valuesOf(page, 'layer:mixer'))?.aquaSaturation)
      .toBeGreaterThan(0);
    await touch('touchStart', [
      { x: sky.x, y: sky.y - 20 },
      { x: sky.x + 80, y: sky.y },
    ]);
    await expect
      .poll(() => valuesOf(page, 'layer:mixer'))
      .toEqual({ blueSaturation: 30 });
    await touch('touchEnd', []);
    await expect(pull(page)).toBeVisible();
  });

  test('a finger picks a color where it lets go, the loupe clear of it', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, fields());
    const group = await openGroup(page, 'Point color');
    const pick = group.getByRole('button', {
      name: 'Pick a color on the photo',
    });
    await expectFingerSized({ pick });
    await pick.tap();
    await expect(pointDropper(page)).toBeVisible();
    const { drag, touch } = await fingerOn(page);
    const from = await onPhoto(page, ...FIELDS.gray.at);
    const to = await onPhoto(page, ...FIELDS.green.at);
    await drag(from, to, { up: false });
    await expect(loupe(page)).toHaveText('60 180 60');
    const box = await loupe(page).boundingBox();
    expect(
      box &&
        (box.y + box.height <= to.y - 20 ||
          box.x >= to.x + 20 ||
          box.x + box.width <= to.x - 20),
    ).toBe(true);
    await touch('touchEnd', []);
    await expect(pointDropper(page)).toHaveCount(0);
    await expect
      .poll(async () => (await pointsOf(page))[0]?.values)
      .toEqual({ color: '#3cb43c' });
  });

  test('all of the wheel is in view, and a finger takes its handle and turns it', async ({
    page,
  }) => {
    await page.goto('/');
    await open(page, fields());
    await openGroup(page, 'Color grading');
    const ranges = gradingOf(page).getByRole('group', {
      name: 'What is graded',
    });
    await ranges.evaluate((element) =>
      element.scrollIntoView({ block: 'start' }),
    );
    await settle(page);
    await expect(ranges).toBeInViewport({ ratio: 1 });
    await expect(wheelOf(page)).toBeInViewport({ ratio: 1 });
    const { drag } = await fingerOn(page);
    await drag(await onWheel(page, 0, 0), await onWheel(page, 210, 60));
    const values = await valuesOf(page, 'layer:color-grading');
    expect(Math.abs(Number(values?.shadowsHue) - 210)).toBeLessThanOrEqual(2);
    expect(
      Math.abs(Number(values?.shadowsSaturation) - 60),
    ).toBeLessThanOrEqual(2);
  });
}
