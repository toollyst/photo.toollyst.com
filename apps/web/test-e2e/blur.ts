import type { Locator, Page } from '@playwright/test';

import { put } from './column';
import { call } from './engine/agent';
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
  return read.values as Record<string, number> & { pins: Pin[]; path: Line[] };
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
