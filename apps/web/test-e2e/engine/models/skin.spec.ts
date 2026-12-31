import type { Page } from '@playwright/test';

import { expect, stubFaceModel, test } from '../../fixtures';
import { call, colorsAt, type Point, start } from '../agent';

/*
 * Smoothing skin (docs/local-models.md): the face layer evens out the tone
 * of the skin its face's points mark, and leaves the eyes and everything
 * past the face's outline as they were. The face model is a stand-in
 * (`stubFaceModel`): one face in the middle, half the picture wide; the
 * pixels of the exported file are checked.
 */

/**
 * A 400 px square PNG, base64, made in the page: skin with blotches (a
 * ripple 12% of the face tall, the kind of unevenness smoothing evens out)
 * and two dark eyes where the stand-in face's eyes are.
 */
const blotchySkin = (page: Page) =>
  page.evaluate(async () => {
    const side = 400;
    const canvas = new OffscreenCanvas(side, side);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    const image = context.createImageData(side, side);
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const blotch = 14 * Math.sin(x / 5) * Math.sin(y / 5.6);
        const eye = [160, 240].some(
          (cx) => ((x - cx) / 20) ** 2 + ((y - 160) / 8) ** 2 <= 1,
        );
        const at = (y * side + x) * 4;
        image.data[at] = eye ? 50 : 205 + blotch;
        image.data[at + 1] = eye ? 35 : 150 + blotch * 0.6;
        image.data[at + 2] = eye ? 30 : 130 + blotch * 0.5;
        image.data[at + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });

/** Points 3 px apart on the left cheek, deep in the skin. */
const CHEEK: Point[] = Array.from({ length: 64 }, (_, i) => [
  (130 + (i % 8) * 3) / 400,
  (195 + Math.floor(i / 8) * 3) / 400,
]);

/** How far the red on the cheek spreads round its mean. */
const spreadOf = (colors: number[][]) => {
  const reds = colors.map((color) => color[0]);
  const mean = reds.reduce((a, b) => a + b, 0) / reds.length;
  return Math.sqrt(
    reds.reduce((sum, red) => sum + (red - mean) ** 2, 0) / reds.length,
  );
};

/** The eyes' middles, and spots past the face's outline. */
const KEPT: Point[] = [
  [0.4, 0.4],
  [0.6, 0.4],
  [0.05, 0.05],
  [0.2, 0.5],
  [0.5, 0.12],
  [0.9, 0.9],
];

test('smooths the skin inside the face, and leaves the eyes and what is past the face', async ({
  page,
}) => {
  const { downloads } = await stubFaceModel(page, [
    { x: 0.5, y: 0.5, size: 0.5 },
  ]);
  await start(page);
  await call(page, 'open_image', {
    name: 'portrait.png',
    mimeType: 'image/png',
    data: await blotchySkin(page),
    photoId: null,
  });
  const before = await colorsAt(page, [...CHEEK, ...KEPT]);
  expect(spreadOf(before.slice(0, CHEEK.length))).toBeGreaterThan(6);

  const made = await call(page, 'reshape_face', {
    photoId: null,
    face: 1,
    set: { skin: 100 },
  });
  expect(made).toMatchObject({ changed: true, settings: { skin: 100 } });
  const after = await colorsAt(page, [...CHEEK, ...KEPT]);
  // The blotches on the cheek are mostly gone...
  expect(spreadOf(after.slice(0, CHEEK.length))).toBeLessThan(
    spreadOf(before.slice(0, CHEEK.length)) * 0.4,
  );
  // ...and the eyes and everything past the face are as they were.
  expect(after.slice(CHEEK.length)).toEqual(before.slice(CHEEK.length));

  const scene = await call(page, 'get_scene', { photoId: null });
  expect(scene.faces).toEqual([
    expect.objectContaining({ settings: { skin: 100 } }),
  ]);
  expect(downloads.count).toBe(0);
});
