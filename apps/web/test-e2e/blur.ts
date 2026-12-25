import type { Locator, Page } from '@playwright/test';

import { put } from './column';
import { call } from './engine/agent';
import { looked } from './engine/looked';
import { expect, openWithPicker, pixelPng, settle, ui } from './fixtures';

/*
 * A blur's places on the photo (docs/build/items/S-16.md), for its tests in
 * any window: what is dragged, by its name, and what the layer then holds.
 */

/** Fine squares, black and white: how much of them is left tells the blur of a place. */
export const squares = (width: number, height: number, side = 6) => ({
  name: `squares-${width}x${height}.png`,
  mimeType: 'image/png',
  buffer: pixelPng(width, height, (x, y) => {
    const on = (Math.floor(x / side) + Math.floor(y / side)) % 2;
    return on ? [235, 235, 235] : [20, 20, 20];
  }),
});

export const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

/** Nothing is being drawn. */
export const drawn = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });

/** Opens a photo and lays a blur of one way over it, selected; its id. */
export async function blurred(
  page: Page,
  file: Parameters<typeof openWithPicker>[1][number] | null,
  values: Record<string, unknown>,
) {
  if (file) {
    await page.goto('/');
    await openWithPicker(page, [file]);
  }
  const { stepId } = await put(page, 'layer:blur', values);
  await settle(page);
  await drawn(page);
  return stepId;
}

export type Pin = { x: number; y: number; blur: number };
type Handle = { x: number; y: number };
export type Line = {
  closed: boolean;
  points: (Handle & { in?: Handle | null; out?: Handle | null })[];
};

/** Everything the blur holds now. */
export async function held(page: Page, stepId: string) {
  const read = await call(
    page,
    'get_photo',
    { photoId: null, detail: stepId },
    'ask',
  );
  return read.values as Record<string, number> & {
    pins: Pin[];
    path: Line[];
    focusStrokes: { color: string }[];
  };
}

/** A handle on the photo, by what it is read as. */
export const grip = (page: Page, name: string) =>
  page.getByRole('slider', { name, exact: true });

/** The middle of the blur on the photo, dragged with the pointer. */
export const middle = (page: Page) =>
  ui(page).stage.getByRole('button', {
    name: /% down\. Arrow keys move it\.$/,
  });

/** The stage: a handle of what is past it stands at its edge. */
export const photoBox = async (page: Page) => {
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  return box;
};

export const centerOf = async (at: Locator) => {
  const box = await at.boundingBox();
  if (!box) throw new Error('not on the stage');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Drags what is there by so many pixels, taken off its very middle: it must not jump there. */
export async function dragBy(
  page: Page,
  at: Locator,
  dx: number,
  dy: number,
  { letGo = true }: { letGo?: boolean } = {},
) {
  const from = await centerOf(at);
  await page.mouse.move(from.x + 3, from.y - 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 3 + dx, from.y - 2 + dy, { steps: 6 });
  if (letGo) await page.mouse.up();
}

/** Drags what is there to a place of the photo, 0–1 across and down. */
export async function dragTo(
  page: Page,
  at: Locator,
  x: number,
  y: number,
  options: { letGo?: boolean } = {},
) {
  const box = await photoBox(page);
  const from = await centerOf(at);
  await dragBy(
    page,
    at,
    box.x + x * box.width - from.x,
    box.y + y * box.height - from.y,
    options,
  );
}

/* ---------- a blur by depth ---------- */

/** The photo of depths: how large it is, and where each thing of it is. */
export const DEPTHS = { width: 900, height: 600 };
/** How blue a cell is says how near it is (`DEPTH_IS_BLUE`), and its squares how blurred. */
export const DEPTH_IS_BLUE = 'b';
export const NEAR = { x: 0.08, y: 0.2, width: 0.2, height: 0.7 };
export const MIDDLE = { x: 0.42, y: 0.25, width: 0.2, height: 0.7 };
/** Middles of them, and places on the wall behind: the higher the farther. */
export const ON = {
  near: [0.18, 0.55],
  middle: [0.52, 0.6],
  wall: [0.8, 0.1],
  low: [0.8, 0.9],
} as const satisfies Record<string, readonly [number, number]>;

const within = (
  { x, y, width, height }: typeof NEAR,
  u: number,
  v: number,
): boolean => u >= x && u < x + width && v >= y && v < y + height;

/** Its pixel `x`, `y`: someone near on the left, someone further in the middle, a wall behind. */
export function depthPixel(x: number, y: number): [number, number, number] {
  const [u, v] = [x / DEPTHS.width, y / DEPTHS.height];
  const lit = (Math.floor(x / 6) + Math.floor(y / 6)) % 2 ? 190 : 60;
  const blue = within(NEAR, u, v)
    ? 230
    : within(MIDDLE, u, v)
      ? 150
      : Math.round(20 + 50 * v);
  return [lit, lit, blue];
}

export const depths = () => ({
  name: 'depths.png',
  mimeType: 'image/png',
  buffer: pixelPng(DEPTHS.width, DEPTHS.height, depthPixel),
});

/** How far (0–255) the photo's file is from the photo of depths, at the most, round places of it; `from`: its left and top pixel, when cropped. */
export async function offAt(
  page: Page,
  places: readonly (readonly [x: number, y: number])[],
  {
    from = [0, 0],
    reach = 6,
  }: { from?: [number, number]; reach?: number } = {},
) {
  const at = places.map(([u, v]) => [
    Math.round(u * DEPTHS.width),
    Math.round(v * DEPTHS.height),
  ]);
  const side = 2 * reach + 1;
  const wanted = at.map(([x, y]) =>
    Array.from({ length: side * side }, (_, i) =>
      depthPixel(x - reach + (i % side), y - reach + Math.floor(i / side)),
    ),
  );
  return looked(
    page,
    ({ data, width }, { at, wanted, from, reach, side }) =>
      at.map(([x, y], place) =>
        wanted[place].reduce((most, color, i) => {
          const column = x - reach + (i % side) - from[0];
          const row = y - reach + Math.floor(i / side) - from[1];
          const p = (row * width + column) * 4;
          return Math.max(
            most,
            ...color.map((value, c) => Math.abs(data[p + c] - value)),
          );
        }, 0),
      ),
    { at, wanted, from, reach, side },
  );
}

/** What is painted over the photo: `there` while its depths are. */
export const painted = (page: Page) =>
  page.locator('[data-stage] [data-painted]:not([inert] *)');

/** The blur's tool or button in the column, by its name. */
export const partButton = (page: Page, name: string) =>
  ui(page).column.getByRole('button', { name, exact: true });
