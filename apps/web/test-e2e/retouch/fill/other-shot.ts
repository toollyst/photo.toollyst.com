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
 * Two shots of one place (docs/build/items/N-30.md): in the first a red
 * thing stands before it, the second is held a little elsewhere, turned and
 * lighter, and shows what is behind.
 */

const W = 640;
const H = 480;
/** The red thing, in pixels. */
export const THING = { x: 270, y: 180, width: 90, height: 130 };
/** It and a little round it, 0–1. */
export const ROUND = {
  x: (THING.x - 8) / W,
  y: (THING.y - 8) / H,
  width: (THING.width + 16) / W,
  height: (THING.height + 16) / H,
};

const chance = (i: number, j: number, seed: number) => {
  let h = Math.imul(i * 374761393 + j * 668265263 + seed * 1442695041, 1);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const soft = (t: number) => t * t * (3 - 2 * t);
function stone(x: number, y: number, seed: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const tx = soft(x - i);
  const ty = soft(y - j);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(
    mix(chance(i, j, seed), chance(i + 1, j, seed), tx),
    mix(chance(i, j + 1, seed), chance(i + 1, j + 1, seed), tx),
    ty,
  );
}

/** What the place is at a point of it. */
const place = (x: number, y: number, seed: number) =>
  40 + 80 * stone(x / 45, y / 45, seed) + 60 * stone(x / 11, y / 11, seed + 1);

type Shot = {
  /** Turned (degrees), moved (px) and lighter by this. */
  turn?: number;
  move?: [number, number];
  light?: number;
  thing?: boolean;
  seed?: number;
};

export const shotOf = (
  name: string,
  { turn = 0, move = [0, 0], light = 1, thing = false, seed = 1 }: Shot = {},
) => {
  const [cos, sin] = [Math.cos, Math.sin].map((f) => f((turn * Math.PI) / 180));
  return {
    name,
    mimeType: 'image/png',
    buffer: pixelPng(W, H, (x, y) => {
      const inThing =
        thing &&
        x >= THING.x &&
        x < THING.x + THING.width &&
        y >= THING.y &&
        y < THING.y + THING.height;
      if (inThing) return [220, 30, 40];
      const level =
        place(x * cos - y * sin + move[0], x * sin + y * cos + move[1], seed) *
        light;
      return [level, level * 0.95, level * 0.9].map((c) =>
        Math.min(255, Math.round(c)),
      ) as [number, number, number];
    }),
  };
};

export const withThing = (name: string) => shotOf(name, { thing: true });
export const elsewhere = (name: string) =>
  shotOf(name, { turn: 1.4, move: [12, -8], light: 1.2 });

const INSIDE: [number, number][] = Array.from({ length: 48 }, (_, k) => [
  THING.x + 6 + (k % 6) * 15,
  THING.y + 5 + Math.floor(k / 6) * 17,
]);

/** How far what shows where the thing stood is from what was behind it: the mean, in levels. */
export async function offBehind(page: Page, photoId: string | null = null) {
  const colors = await colorsAt(
    page,
    INSIDE.map(([x, y]): Point => [(x + 0.5) / W, (y + 0.5) / H]),
    photoId,
  );
  const offs = colors.map(([r], k) => Math.abs(r - place(...INSIDE[k], 1)));
  return offs.reduce((sum, off) => sum + off, 0) / offs.length;
}

/** The selection filled from the other open photo, by hand. */
export function filledByHand() {
  for (const [path, apply, name] of [
    ['/', 'Apply', 'Another photo'],
    ['/ko', '적용', '다른 사진'],
  ] as const) {
    test(`what stood in the way is filled from another shot: ${path}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.goto(path);
      await openWithPicker(page, [elsewhere('two.png'), withThing('one.png')]);
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      // The one opened last is the one shown.
      await idle(page);
      expect(await offBehind(page)).toBeGreaterThan(40);
      await selectArea(page, {
        kind: 'rect',
        xy: [ROUND.x, ROUND.y, ROUND.width, ROUND.height],
      });
      await edgeThere(page);
      if ((page.viewportSize()?.width ?? 0) < 640) {
        await page.keyboard.press('m');
        await ui(page).editor.locator('[data-area-works]').click();
      }
      await doWork(page, 'fill');
      const way = page.locator('[data-fill-way="photo"]');
      await expect(way).toHaveText(name);
      await way.click();
      // The other open photo is picked already.
      const shots = ui(page).column.locator('#fill-shots select');
      await expect(shots).toHaveCount(1);
      await expect(shots.locator('option:checked')).toHaveText('two.png');
      await settle(page);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      await ui(page).column.getByRole('button', { name: apply }).click();
      await expect
        .poll(async () => (await stepsNow(page))[0]?.values?.fill)
        .toBe('photo');
      await idle(page);
      expect(await offBehind(page)).toBeLessThan(3);
      await settle(page);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      await page.keyboard.press('ControlOrMeta+z');
      await idle(page);
      expect(await offBehind(page)).toBeGreaterThan(40);
    });
  }
}
