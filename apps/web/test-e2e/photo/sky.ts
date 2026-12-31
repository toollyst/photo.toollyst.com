import type { Page } from '@playwright/test';

import { colorsAt, keepModels, openImage, start } from '../engine/agent';
import { keptFinders, standInFoundModels } from '../files/found-models';
import {
  expect,
  notBusy,
  pixelPng,
  settle,
  type TestFile,
  ui,
} from '../fixtures';
import { openValues } from '../screens/column';
import { openFeature } from '../text/versions';

/*
 * Landscapes for a new sky (docs/build/items/S-33.md): a sky over a green
 * ground, the only green there is, which is how the model stood in tells one
 * from the other. The ground's top is a wave, as hills are.
 */

export type Rgb = readonly [number, number, number];

/** How high the hills are, of the picture's height. */
const HILLS = 0.03;

export function landscape({
  name = 'field.png',
  width = 480,
  height = 320,
  horizon = 0.4,
  top = [70, 130, 220],
  low = [170, 205, 245],
  ground = [80, 110, 70],
}: {
  name?: string;
  width?: number;
  height?: number;
  /** Where its sky ends, 0–1 of its height. */
  horizon?: number;
  /** Its sky at the top, and at the horizon. */
  top?: Rgb;
  low?: Rgb;
  ground?: Rgb;
} = {}): TestFile {
  return {
    name,
    mimeType: 'image/png',
    buffer: pixelPng(width, height, (x, y) => {
      const hill =
        horizon + (HILLS * (1 - Math.cos((x / width) * Math.PI * 6))) / 2;
      const down = y / height;
      const [r, g, b] =
        down < hill
          ? top.map((v, c) => v + ((low[c] - v) * down) / hill)
          : ground;
      return [Math.round(r), Math.round(g), Math.round(b)];
    }),
  };
}

/** Red over orange, its own ground a green nothing of the photo's is like. */
export const SUNSET = landscape({
  name: 'sunset.png',
  width: 600,
  height: 400,
  horizon: 0.6,
  top: [150, 40, 90],
  low: [250, 150, 60],
  ground: [0, 60, 0],
});
export const NIGHT = landscape({
  name: 'night.png',
  width: 400,
  height: 500,
  horizon: 0.7,
  top: [8, 10, 40],
  low: [40, 44, 90],
  ground: [0, 40, 0],
});

/** Opens a landscape in front, its skies open behind it, with the model that finds a sky (or without it). */
export async function openSkies(
  page: Page,
  {
    photo = landscape(),
    skies = [SUNSET],
    hasModel = true,
    path,
  }: {
    photo?: TestFile;
    skies?: TestFile[];
    hasModel?: boolean;
    path?: string;
  } = {},
) {
  const models = await standInFoundModels(page, { skies: true });
  if (hasModel) await keepModels(page, keptFinders(['sky']));
  await start(page, path);
  const ids: string[] = [];
  for (const sky of skies) ids.push(await openImage(page, sky));
  const photoId = await openImage(page, photo);
  await expect(ui(page).stage).toBeVisible();
  await settle(page);
  return { photoId, skies: ids, models };
}

/** The screen the skies are chosen on, from the photo's features. */
export async function openSkyScreen(page: Page) {
  await openFeature(page, 'sky-replacement');
  const screen = ui(page).column.locator('[data-sky-choices]');
  await expect(screen).toBeVisible();
  return screen;
}

export const skyPart = (page: Page) => ui(page).column.locator('[data-sky]');

/** Puts one of the open photos' skies in by its picture; its values, in view. */
export async function chooseSky(page: Page, skyId: string) {
  const screen = await openSkyScreen(page);
  await screen.locator(`[data-reference="${skyId}"]`).click();
  await notBusy(page, { timeout: 20_000 });
  await openValues(page);
  await expect(skyPart(page)).toBeVisible();
  return skyPart(page);
}

/** Colors down a column of the photo, from its top. */
export const downAt = (page: Page, x: number, count = 21) =>
  colorsAt(
    page,
    Array.from({ length: count }, (_, i) => [x, (i + 0.5) / count]),
  );
