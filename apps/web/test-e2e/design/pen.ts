import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { expect, ui } from '../fixtures';
import { retouched } from '../retouch/retouch';
import {
  areaStage,
  blank,
  onScreen,
  photoBox,
  type XY,
} from '../selection/area-draw';

/*
 * A hand with the pen, the curvature tool and a path's points
 * (docs/build/items/S-50.md): a canvas, presses at its pixels, and what the
 * layer's path has come to, in the same pixels.
 */

export const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
export const undo = (page: Page) => page.keyboard.press(`${MOD}+z`);
export const redo = (page: Page) => page.keyboard.press(`Shift+${MOD}+z`);

export type Handled = { x: number; y: number; in?: At; out?: At };
type At = { x: number; y: number };
export type Drawn = { closed: boolean; points: Handled[] }[];
type Placement = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};

export const SIZE: XY = [1200, 800];

/** An empty canvas with a tool in hand, by its key. */
export async function penOn(page: Page, tool: string | null, size: XY = SIZE) {
  await blank(page, ...size);
  await expect(ui(page).stage).toBeVisible();
  if (!tool) return;
  await page.keyboard.press(tool);
  await expect(areaStage(page)).toBeVisible();
}

/** A place of the photo's pixels on the screen, not rounded. */
export async function spot(page: Page, [x, y]: XY, size: XY = SIZE) {
  return onScreen(page, size, [x - 0.5, y - 0.5]);
}

export async function press(page: Page, at: XY, size: XY = SIZE) {
  await page.mouse.click(...(await spot(page, at, size)));
}

/** Presses at the first place and lets go at the last, by way of the others. */
export async function drag(page: Page, places: readonly XY[], size: XY = SIZE) {
  const [first, ...rest] = places;
  await page.mouse.move(...(await spot(page, first, size)));
  await page.mouse.down();
  for (const at of rest) {
    await page.mouse.move(...(await spot(page, at, size)), { steps: 4 });
  }
  await page.mouse.up();
}

/** The path layers, their points in pixels of the photo. */
export async function paths(page: Page, size: XY = SIZE) {
  const layers = await retouched(page);
  return layers
    .filter(({ kind }) => kind === 'path')
    .map(({ id, values }) => ({
      id,
      values,
      path: onPhoto(values.path as Drawn, values.placement as Placement, size),
    }));
}

/** Points in a box (turned about its middle) in pixels of the photo. */
function onPhoto(path: Drawn, box: Placement, [width, height]: XY): Drawn {
  const turn = (box.rotation * Math.PI) / 180;
  const [w, h] = [box.width * width, box.height * height];
  const [cx, cy] = [box.x * width + w / 2, box.y * height + h / 2];
  const to = ({ x, y }: At): At => {
    const [dx, dy] = [(x - 0.5) * w, (y - 0.5) * h];
    return {
      x: cx + dx * Math.cos(turn) - dy * Math.sin(turn),
      y: cy + dx * Math.sin(turn) + dy * Math.cos(turn),
    };
  };
  return path.map(({ closed, points }) => ({
    closed,
    points: points.map((point) => ({
      ...to(point),
      ...(point.in ? { in: to(point.in) } : {}),
      ...(point.out ? { out: to(point.out) } : {}),
    })),
  }));
}

/** How many points wait in the hand. */
export const waiting = (page: Page) =>
  page
    .locator('[data-pen-points]')
    .getAttribute('data-pen-points')
    .then(Number);

/** The points of the path in hand, and how many are picked. */
export const editing = (page: Page) => {
  const said = page.locator('[data-path-points]');
  return {
    count: () => said.getAttribute('data-path-points').then(Number),
    picked: () => said.getAttribute('data-picked').then(Number),
  };
};

/** How many px of the screen a pixel of the photo is. */
export const scaleOf = async (page: Page, [width]: XY = SIZE) =>
  (await photoBox(page)).width / width;

/** Puts a path on the photo, selected. */
export async function withPath(
  page: Page,
  values: Record<string, unknown>,
): Promise<string> {
  const { stepId } = await addLayer(page, 'layer:path', values);
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  return id;
}
