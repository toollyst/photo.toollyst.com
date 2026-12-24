import type { Page } from '@playwright/test';

import { pixelPng, type TestFile } from '../fixtures';
import { type Color, call, exported, type Point, photoOf } from './agent';

/*
 * What the tests of a photo's own light and color share, an agent's and a
 * person's: a photo and a RAW with a card that should be gray, where that
 * is in the picture, and the values as they are read.
 */

export const [W, H] = [120, 80];
/** Where the card is that should be gray: inside [0.2–0.35] × [0.25–0.5] of the photo. */
const inCard = (x: number, y: number) =>
  x >= W * 0.2 && x < W * 0.35 && y >= H * 0.25 && y < H * 0.5;

/** The card's color on the photo. */
export const CARD: [number, number, number] = [150, 138, 124];

/** A colorful scene with a warm card, no two places alike. */
export const scene = (x: number, y: number): [number, number, number] =>
  inCard(x, y) ? CARD : [40 + x, 200 - 2 * y, 60 + ((x * 3) % 90)];

/** A colorful scene with a warm card, as a photo. */
export const roomPhoto = (name = 'room.png'): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(W, H, scene),
});

/** The same as a sensor's light (0–1): the card at a tenth, a few pixels full. */
export const light = (x: number, y: number): [number, number, number] =>
  inCard(x, y)
    ? [0.12, 0.1, 0.07]
    : x > W - 3 && y < 3
      ? [1, 1, 1]
      : [0.02 + x / 900, 0.16 - y / 700, 0.03 + ((x * 3) % 90) / 900];

export const RAW = {
  name: 'scene.arw',
  mimeType: 'image/x-raw',
  buffer: Buffer.from('not really a raw'),
};
export const values16 = (of: typeof light) =>
  Array.from({ length: W * H }, (_, i) =>
    of(i % W, Math.floor(i / W)).map((v) => Math.round(v * 65535)),
  ).flat();

export const spread = (color: Color) => Math.max(...color) - Math.min(...color);

/** The middle (0–1) of the largest patch of `color` in the finished picture. */
export async function placeOf(page: Page, color: Color): Promise<Point> {
  const file = await exported(page);
  return page.evaluate(
    async ({ data, type, color }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const picture = await createImageBitmap(new Blob([bytes], { type }));
      const { width, height } = picture;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(picture, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      let [x, y, count] = [0, 0, 0];
      for (let i = 0; i < width * height; i++) {
        if (!color.every((v, c) => Math.abs(pixels[i * 4 + c] - v) < 4)) {
          continue;
        }
        x += (i % width) + 0.5;
        y += Math.floor(i / width) + 0.5;
        count++;
      }
      if (!count) throw new Error(`no ${color} in the picture`);
      return [x / count / width, y / count / height] as [number, number];
    },
    { data: file.base64, type: file.mimeType, color: color.slice(0, 3) },
  );
}

export const pick = (page: Page, [x, y]: Point) =>
  call(page, 'pick_white_balance', { photoId: null, at: { x, y } });

type Line = { toolId: string; values?: Record<string, unknown> };
/** The photo's steps on no layer, in order: its canvas's, then its own. */
export async function stepsOf(page: Page, photoId?: string): Promise<Line[]> {
  const { canvas = [], layers } = (await photoOf(
    page,
    photoId ?? null,
    'layers',
  )) as { canvas?: Line[]; layers: Line[] };
  return [...canvas, ...layers];
}

/** The values of the photo's step of a tool that differ from its layer's; undefined without one. */
export async function valuesOf(page: Page, tool: string, photoId?: string) {
  const step = (await stepsOf(page, photoId)).find(
    (each) => each.toolId === tool,
  );
  return step && { ...step.values };
}
