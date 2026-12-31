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
 * Skin where the stand-in model says a face is, with pimples and moles on it:
 * what blood takes of the light, and what pigment does.
 */

export const SIZE: XY = [900, 900];
const FACE: StandInFace = { x: 0.5, y: 0.5, size: 0.8 };
const SKIN = [0.84, 0.64, 0.52] as const;
const BLOOD = [0.04, 0.32, 0.28] as const;
const PIGMENT = [0.34, 0.52, 0.64] as const;

export const PIMPLES: XY[] = [
  [330, 560],
  [560, 590],
  [450, 760],
];
/** The last of them is faint. */
const FAINT = [1, 1, 0.4];
export const MOLES: XY[] = [
  [290, 480],
  [600, 520],
];

export const skinAt = (x: number, y: number): [number, number, number] => {
  const noise = (((x * 7 + y * 13) % 11) - 5) / 700;
  const takes = (c: number) =>
    [
      ...PIMPLES.map((at, i) => [at, BLOOD, 7, FAINT[i]] as const),
      ...MOLES.map((at) => [at, PIGMENT, 6, 1] as const),
    ].reduce(
      (sum, [[cx, cy], by, r, share]) =>
        sum +
        share * by[c] * Math.exp(-((Math.hypot(x - cx, y - cy) / r) ** 4)),
      0,
    );
  const of = (c: number) =>
    Math.round(255 * SKIN[c] * Math.exp(-takes(c)) * (1 + noise));
  return [of(0), of(1), of(2)];
};

/** Opens the app where that face is found, and the photo of it. */
export async function openFace(
  page: Page,
  {
    path = '/',
    faces = [FACE],
    kept = true,
  }: { path?: string; faces?: StandInFace[]; kept?: boolean } = {},
) {
  await page.context().route(FACE_RUNTIME_URLS, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInRuntime(faces, 0, []),
    }),
  );
  if (kept) await keepModels(page, keptItem('faces'));
  await start(page, path);
  await openWithPicker(page, [
    {
      name: 'face.png',
      mimeType: 'image/png',
      buffer: pixelPng(SIZE[0], SIZE[1], skinAt),
    },
  ]);
  await settle(page);
}
