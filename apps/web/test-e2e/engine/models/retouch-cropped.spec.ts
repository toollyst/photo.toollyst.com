import type { Page } from '@playwright/test';

import { expect, pixelPng, test } from '../../fixtures';
import {
  addLayer,
  call,
  exported,
  openImage,
  setValues,
  start,
} from '../agent';

/*
 * What was retouched stays as it was when the photo is cropped after: where
 * a stroke took its pixels from may be cut away, all of it or half
 * (docs/build/items/S-30.md).
 */

type Rgb = [number, number, number];
const [WIDTH, HEIGHT] = [600, 400];

/** A wall lit from the left, fine texture all over it, and a black spot at 420, 200. */
const wall = (x: number, y: number): Rgb => {
  if ((x - 420) ** 2 + (y - 200) ** 2 < 10 ** 2) return [0, 0, 0];
  const grain = ((x * 7 + y * 13) % 11) + ((x * 3) ^ (y * 5)) / 64;
  return [90 + x / 8 + grain, 80 + x / 10 + grain, 120 + y / 10 + grain];
};

/** The finished picture's pixels, RGBA, in a box of it. */
async function pixelsIn(
  page: Page,
  box: { x: number; y: number; width: number; height: number } | null = null,
) {
  const file = await exported(page);
  const { width, height, data } = await page.evaluate(
    async ({ data, type, box }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const { x, y, width, height } = box ?? {
        x: 0,
        y: 0,
        width: bitmap.width,
        height: bitmap.height,
      };
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, -x, -y);
      const pixels = context.getImageData(0, 0, width, height).data;
      let text = '';
      for (let i = 0; i < pixels.length; i += 8192) {
        text += String.fromCharCode(...pixels.subarray(i, i + 8192));
      }
      return { width, height, data: btoa(text) };
    },
    { data: file.base64, type: file.mimeType, box },
  );
  return { width, height, data: Buffer.from(data, 'base64') };
}

/** The most any channel of `a` is off `b`. */
const worst = (a: Buffer, b: Buffer) => {
  let most = 0;
  for (let i = 0; i < a.length; i++)
    most = Math.max(most, Math.abs(a[i] - b[i]));
  return most;
};

const retouch = (page: Page, args: Record<string, unknown>) =>
  call(page, 'retouch', {
    photoId: null,
    strokes: null,
    box: null,
    by: null,
    stepId: null,
    ...args,
  });

const photo = {
  name: 'wall.png',
  mimeType: 'image/png',
  buffer: pixelPng(WIDTH, HEIGHT, wall),
};

/** The spot mended from 150 px (all cut away below) or 30 px to its left (half). */
const WAYS = [
  ['heal', (dx: number) => ({ kind: 'heal', dx })],
  ['clone', (dx: number) => ({ kind: 'clone', dx })],
  ['patch', (dx: number) => ({ kind: 'patch', dx })],
] as const;

for (const [name] of WAYS) {
  for (const [how, dx] of [
    ['all', -150],
    ['half', -30],
  ] as const) {
    test(`${name}: a source with ${how} of it cropped away still mends the spot`, async ({
      page,
    }) => {
      await start(page);
      await openImage(page, photo);
      await retouch(
        page,
        name === 'patch'
          ? {
              kind: name,
              box: [404 / WIDTH, 184 / HEIGHT, 32 / WIDTH, 32 / HEIGHT],
              by: [dx / WIDTH, 0],
            }
          : {
              kind: name,
              strokes: [
                {
                  points: [420.3 / WIDTH, 200.4 / HEIGHT],
                  size: (24.3 / HEIGHT) * 100,
                  from: [(420.3 + dx) / WIDTH, 200.4 / HEIGHT],
                },
              ],
            },
      );
      // The crop's left edge is 30 px left of the spot.
      const kept = { x: 390, y: 100, width: 180, height: 200 };
      const before = await pixelsIn(page, kept);
      const { stepId } = (await addLayer(page, 'layer:crop', {
        area: {
          x: kept.x / WIDTH,
          y: kept.y / HEIGHT,
          width: kept.width / WIDTH,
          height: kept.height / HEIGHT,
        },
        aspect: 'free',
      })) as { stepId: string };
      const after = await pixelsIn(page);
      expect([after.width, after.height]).toEqual([kept.width, kept.height]);
      expect(worst(after.data, before.data)).toBeLessThanOrEqual(1);
      // The crop taken off: what it was.
      await setValues(page, stepId, {
        area: { x: 0, y: 0, width: 1, height: 1 },
      });
      expect(worst((await pixelsIn(page, kept)).data, before.data)).toBe(0);
    });
  }
}
