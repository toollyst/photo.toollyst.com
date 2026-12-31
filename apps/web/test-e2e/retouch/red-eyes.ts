import {
  FACE_RUNTIME_URLS,
  keptItem,
  type StandInFace,
  standInRuntime,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import { keepModels, start } from '../engine/agent';
import { openWithPicker, pixelPng, settle } from '../fixtures';
import type { XY } from '../selection/area-draw';

/*
 * A face with pupils a flash lit where the stand-in model says its eyes
 * are, a red scarf under it and a cat's shining eyes beside it.
 */

export const SIZE: XY = [900, 600];
export const PUPIL = 7;
export const FACE: StandInFace = { x: 0.3, y: 0.4, size: 0.3 };
export type Shown = { eyes: readonly XY[]; cat: XY };

const RED = [205, 40, 44] as const;
const SHINE = [130, 235, 160] as const;
export const CAT: XY = [700, 220];
export const SCARF: XY = [860, 560];

/** The photo with pupils there. */
export const photoWith = (eyes: readonly XY[]) =>
  pixelPng(SIZE[0], SIZE[1], (x, y) => {
    for (const [cx, cy] of eyes) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < PUPIL) return [...RED];
      if (d < 2 * PUPIL) return [92, 62, 44];
    }
    const cat = Math.hypot(x - CAT[0], y - CAT[1]);
    if (cat < 14) return [...SHINE];
    if (cat < 90) return [52, 48, 46];
    if (y > 520) return [200, 30, 36];
    const grain = ((x * 7 + y * 13) % 7) - 3;
    return [214 + grain, 162 + grain, 134 + grain];
  });

/** Opens the app where that face is found, and the photo with those pupils. */
export async function openEyes(
  page: Page,
  eyes: readonly XY[],
  { path = '/', faces = [FACE] }: { path?: string; faces?: StandInFace[] } = {},
) {
  await page.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInRuntime(faces, 0, []),
    }),
  );
  await keepModels(page, keptItem('faces'));
  await start(page, path);
  await openWithPicker(page, [
    { name: 'flash.png', mimeType: 'image/png', buffer: photoWith(eyes) },
  ]);
  await settle(page);
}
