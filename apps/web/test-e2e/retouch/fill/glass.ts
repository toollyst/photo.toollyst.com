import { pixelPng } from '@photo/test-assets';
import type { Page } from '@playwright/test';

import { colorsAt, type Point } from '../../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
} from '../../fixtures';
import { doWork, idle, stepsNow } from '../../selection/area-work';
import { edgeThere, selectArea } from '../../selection/selection';

/*
 * A reflection in a window taken off (docs/build/items/N-30.md): boards in
 * focus, and a warm lamp the glass shows over them, which is not.
 */

const W = 600;
const H = 440;

const boards = (x: number, y: number) =>
  x % 150 < 8 || y % 110 < 8
    ? 0.03
    : (Math.floor(x / 150) + Math.floor(y / 110)) % 2
      ? 0.3
      : 0.08;
const lamp = (x: number, y: number) =>
  0.3 * Math.exp(-(((x - 300) / 84) ** 2) - ((y - 220) / 68) ** 2);
/** Light 0–1 as the file's numbers. */
const level = (light: number) =>
  Math.round(
    255 *
      (light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055),
  );

export const behindGlass = (name: string) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(W, H, (x, y) => {
    const [scene, over] = [boards(x, y), lamp(x, y)];
    return [1, 0.8, 0.5].map((c) => level(scene + c * over)) as [
      number,
      number,
      number,
    ];
  }),
});

/** Where the lamp is, with room round it: 0–1. */
export const LAMP = { x: 0.1, y: 0.08, width: 0.8, height: 0.84 };

const PLACES: [number, number][] = [
  [230, 170],
  [260, 250],
  [340, 190],
  [370, 260],
  [275, 205],
  [330, 270],
];

/** How many levels lighter than the boards alone the middle is, on average. */
export async function lighter(page: Page, photoId: string | null = null) {
  const colors = await colorsAt(
    page,
    PLACES.map(([x, y]): Point => [(x + 0.5) / W, (y + 0.5) / H]),
    photoId,
  );
  return (
    colors.reduce((sum, [r], k) => sum + (r - level(boards(...PLACES[k]))), 0) /
    PLACES.length
  );
}

export function glassByHand() {
  for (const [path, apply, name] of [
    ['/', 'Apply', 'Less reflection'],
    ['/ko', '적용', '반사 줄이기'],
  ] as const) {
    test(`what a window shows is taken off: ${path}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto(path);
      await openWithPicker(page, [behindGlass('window.png')]);
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const before = await lighter(page);
      expect(before).toBeGreaterThan(30);
      await selectArea(page, {
        kind: 'ellipse',
        xy: [LAMP.x, LAMP.y, LAMP.width, LAMP.height],
      });
      await edgeThere(page);
      if ((page.viewportSize()?.width ?? 0) < 640) {
        await page.keyboard.press('m');
        await ui(page).editor.locator('[data-area-works]').click();
      }
      await doWork(page, 'fill');
      const way = page.locator('[data-fill-way="reflection"]');
      await expect(way).toHaveText(name);
      await way.click();
      await settle(page);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      await ui(page).column.getByRole('button', { name: apply }).click();
      await expect
        .poll(async () => (await stepsNow(page))[0]?.values?.fill)
        .toBe('reflection');
      await idle(page);
      expect(Math.abs(await lighter(page))).toBeLessThan(before / 2);
      await settle(page);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
    });
  }
}
