import type { Page } from '@playwright/test';

import { addLayer, photoOf } from '../engine/agent';
import { expect, notBusy, pixelPng, settle, ui } from '../fixtures';
import { onScreen, type XY } from '../selection/area-draw';
import { openThings } from '../selection/find';

/*
 * A photo to lay art on (docs/build/items/N-05.md), 600 × 400 on white: a
 * light can seen from above, a dark box, and what is asked of a mockup.
 */

export const SIZE: XY = [600, 400];
/** The can: its middle, half its width, its rim and its foot, how far those bend. */
const CAN = { x: 160, half: 80, top: 110, foot: 310, bends: [16, 18] };
const BOX = { left: 360, top: 120, right: 560, bottom: 280 };
export const ON = {
  can: [CAN.x, 220] as XY,
  box: [460, 200] as XY,
  nothing: [300, 30] as XY,
};
const LIGHT = [225, 215, 200] as const;
const DARK = [40, 44, 52] as const;

function colorAt(x: number, y: number): readonly [number, number, number] {
  const across = (x + 0.5 - CAN.x) / CAN.half;
  if (Math.abs(across) < 1) {
    const ring = Math.sqrt(1 - across * across);
    const from = CAN.top - CAN.bends[0] * ring;
    if (y >= from && y < CAN.foot + CAN.bends[1] * ring) return LIGHT;
  }
  return x >= BOX.left && x < BOX.right && y >= BOX.top && y < BOX.bottom
    ? DARK
    : [255, 255, 255];
}

/** Opens it with a red square on it at the top right, selected; what finds things is on the device unless `items` says otherwise. */
export async function openToLay(
  page: Page,
  options: { path?: string; items?: readonly string[] } = {},
) {
  await openThings(page, {
    items: ['objects'],
    file: {
      name: 'shelf.png',
      mimeType: 'image/png',
      buffer: pixelPng(SIZE[0], SIZE[1], colorAt),
    },
    ...options,
  });
  const { stepId, layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    strokeWidth: 0,
    placement: { x: 0.75, y: 0.02, width: 0.08, height: 0.12, rotation: 0 },
  });
  await settle(page);
  return { art: String(layerId), shape: String(stepId) };
}

export const mockupButton = (page: Page) =>
  ui(page).column.locator('[data-mockup]');
export const net = (page: Page) => page.locator('[data-mockup-net]');
export const stageOf = (page: Page) => page.locator('[data-mockup-stage]');
/** One of its options, by what it is. */
export const option = (page: Page, name: string) =>
  page.locator(`[data-mockup-${name}]:visible`);

export type Laid = {
  face: number[];
  u: number;
  v: number;
  size: number;
  turn: number;
};

/** Where the art lies, as the document has it; null when it is on nothing. */
export async function laidOn(page: Page, art: string): Promise<Laid | null> {
  const { laid } = (await photoOf(page, null, art)) as { laid?: Laid };
  return laid ?? null;
}

export async function press(page: Page, at: XY) {
  await page.mouse.click(...(await onScreen(page, SIZE, at)));
}

/** Drawn, and nothing goes on moving. */
export async function drawnNow(page: Page) {
  await expect(net(page)).toBeVisible();
  await notBusy(page);
  await settle(page);
}
