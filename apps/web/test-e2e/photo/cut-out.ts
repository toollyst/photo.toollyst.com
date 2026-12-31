import { clearPng } from '@photo/test-assets';
import type { Page } from '@playwright/test';

import { call, keepModels, openImage, start } from '../engine/agent';
import { keptFinders, standInFoundModels } from '../files/found-models';
import { expect, pixelPng, settle, type TestFile, ui } from '../fixtures';
import { steps } from '../screens/add-sheet';
import { openValues, pickStep } from '../screens/column';
import { landscape, type Rgb } from './sky';

/*
 * A figure cut out of another photo, clean, sharp and cool, put in a room
 * that is none of these (docs/build/items/S-33.md): what makes it belong
 * there is measured.
 */

export type Room = {
  name: string;
  wall: Rgb;
  floor: Rgb;
  /** Its bars are blurred over this many pixels. */
  blur: number;
  /** How far its grain goes from its color, in levels. */
  grain: number;
};

const [W, H] = [600, 450];
/** Where the floor starts, 0–1. */
const FLOOR = 0.7;

/** The same number for a pixel every time, −1 to 1. */
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;
};

const room = ({ name, wall, floor, blur, grain }: Room): TestFile => ({
  name: `${name}.png`,
  mimeType: 'image/png',
  buffer: pixelPng(W, H, (x, y) => {
    // Bars 100 px apart, 20 wide, their sides as soft as the room is out of focus.
    const off = Math.abs((x % 100) - 50) - 10;
    const bar = 1 - Math.min(1, Math.max(0, off / Math.max(1, blur) + 0.5));
    const onFloor = Math.min(
      1,
      Math.max(0, (y - FLOOR * H) / Math.max(1, blur) + 0.5),
    );
    const [r, g, b] = wall.map((v, c) => {
      const behind = v * (1 - 0.35 * bar);
      return (
        behind + (floor[c] - behind) * onFloor + noise(x + c * 7, y) * grain
      );
    });
    return [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v)))) as [
      number,
      number,
      number,
    ];
  }),
});

/** A head, a neck and a body, in checks of two cool greys close to each other, as cloth is, its outline soft over a pixel. */
const FIGURE: TestFile = {
  name: 'figure.png',
  mimeType: 'image/png',
  buffer: clearPng(200, 300, (x, y) => {
    const head = 45 - Math.hypot(x - 100, y - 55);
    const body = Math.min(75 - Math.abs(x - 100), y - 105, 292 - y);
    const neck = Math.min(18 - Math.abs(x - 100), y - 55, 292 - y);
    const inside = Math.max(head, body, neck);
    const [r, g, b] =
      (Math.floor(x / 12) + Math.floor(y / 12)) % 2
        ? [180, 197, 228]
        : [198, 214, 242];
    return [r, g, b, Math.round(255 * Math.min(1, Math.max(0, inside + 0.5)))];
  }),
};

export const ROOMS: readonly Room[] = [
  {
    name: 'evening',
    wall: [170, 110, 60],
    floor: [90, 60, 40],
    blur: 14,
    grain: 8,
  },
  {
    name: 'cellar',
    wall: [60, 64, 58],
    floor: [40, 40, 36],
    blur: 4,
    grain: 9,
  },
  {
    name: 'beach',
    wall: [190, 205, 215],
    floor: [205, 180, 140],
    blur: 20,
    grain: 4,
  },
  {
    name: 'forest',
    wall: [70, 95, 60],
    floor: [80, 74, 50],
    blur: 10,
    grain: 10,
  },
  {
    name: 'studio',
    wall: [150, 150, 152],
    floor: [120, 118, 116],
    blur: 1,
    grain: 6,
  },
];

/** Where the figure stands: on the floor, a bar behind its middle, 0–1 of the room. */
export const STANDS = { x: 0.3167, y: 0.43, width: 0.2, height: 0.4 };

/** Opens a room with the figure put in it, and its picture selected. */
export async function openRoom(page: Page, of: Room = ROOMS[0], path?: string) {
  await start(page, path);
  const figure = await openImage(page, FIGURE);
  const photoId = await openImage(page, room(of));
  const added = await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:image',
    values: { photos: [figure], placement: { ...STANDS, rotation: 0 } },
    layerId: null,
  });
  await pickStep(page, added.stepId as string);
  await expect(ui(page).stage).toBeVisible();
  await settle(page);
  return {
    photoId,
    stepId: added.stepId as string,
    layerId: added.layerId as string,
  };
}

/** The figure on a field: its box, 0–1, as its picture is shaped; its head at 0.367 and its feet at 0.837 of it down. */
const ON_FIELD = { x: 0.4, y: 0.35, width: 0.2222, height: 0.5 };

/**
 * Opens a field with the figure put on it, its picture selected, and the
 * model that tells how far things are stood in: the ground ends at
 * `horizon` (null: a wall is all there is). `hasModel` false: not here yet.
 */
export async function openField(
  page: Page,
  {
    horizon = 0.4,
    hasModel = true,
    path,
  }: { horizon?: number | null; hasModel?: boolean; path?: string } = {},
) {
  await standInFoundModels(page, { horizon });
  if (hasModel) await keepModels(page, keptFinders(['depth']));
  await start(page, path);
  const figure = await openImage(page, FIGURE);
  const photoId = await openImage(page, landscape());
  const added = await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:image',
    values: { photos: [figure], placement: { ...ON_FIELD, rotation: 0 } },
    layerId: null,
  });
  await pickStep(page, added.stepId as string);
  await expect(ui(page).stage).toBeVisible();
  await settle(page);
  return {
    photoId,
    stepId: added.stepId as string,
    layerId: added.layerId as string,
  };
}

/** The part that fits it, in view. */
export async function fitPart(page: Page) {
  const column = await openValues(page);
  const part = column.locator('[data-fit]');
  await part.scrollIntoViewIfNeeded();
  return part;
}

export const FIT_NAMES = [
  'Colors and light',
  'Focus',
  'Grain',
  'Light round the edge',
  'Shadow on the ground',
] as const;

/** Those of the five that are on, in the order they work, by the layers of the photo. */
export const fitsOn = async (page: Page) =>
  (await steps(page)).flatMap(({ toolId = '', hidden }) =>
    /harmonize|match-focus|match-grain|light-wrap|cast-shadow/.test(toolId) &&
    !hidden
      ? [toolId.slice('layer:'.length)]
      : [],
  );
