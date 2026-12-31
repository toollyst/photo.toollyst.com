import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  colorsAt,
  exported,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * A layer's strokes have no count (RT-139, the user, 2026-10-25): the
 * render worker keeps what the earlier strokes drew and draws a new
 * stroke over it alone. What it draws so must be exactly what drawing
 * every stroke again draws: a layer painted stroke by stroke is set
 * beside the same strokes laid at once on another photo, whose drawing
 * nothing kept (a setting that changes nothing it draws keys it apart),
 * pixel for pixel; and an earlier stroke changed draws from before it.
 */

type Args = Record<string, unknown>;

const stroke = (i: number, extra: Args = {}): Args => ({
  erase: i % 7 === 6,
  size: 6 + (i % 4) * 3,
  color: ['#e03020', '#2080e0', '#20a040', '#f0c000'][i % 4],
  soft: i % 3 === 0 ? 40 : null,
  points: [
    0.1 + ((i * 13) % 8) / 10,
    0.15 + ((i * 7) % 7) / 10,
    0.5,
    0.5,
    0.1 + ((i * 5 + 3) % 8) / 10,
    0.15 + ((i * 11 + 2) % 7) / 10,
  ],
  ...extra,
});

/** Plain lines, brush dabs, a dirty mixer brush reading all under it, and an auto mask. */
const PAINT = Array.from({ length: 14 }, (_, i) =>
  stroke(
    i,
    [
      {},
      { brush: { hardness: 30, spacing: 20 } },
      { brush: { mixer: true, dirty: true, wet: 70, load: 40, mix: 60 } },
      {
        brush: {
          mixer: true,
          wet: 80,
          load: 20,
          mix: 70,
          sampleAll: true,
        },
      },
      { autoMask: 30 },
      { brush: { texture: 'canvas', textureDepth: 60, sizeJitter: 40 } },
    ][i % 6],
  ),
);

/** Every pixel of a photo's finished image, as text to compare. */
async function pixelsOf(page: Page, photoId: string): Promise<string> {
  const file = await exported(page, { photoId });
  return page.evaluate(
    async ({ data, type }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const rgba = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let text = '';
      for (let i = 0; i < rgba.length; i += 4096) {
        text += String.fromCharCode(...rgba.subarray(i, i + 4096));
      }
      return btoa(text);
    },
    { data: file.base64, type: file.mimeType },
  );
}

/** A white canvas with a blue ellipse on it: what strokes read and copy. */
async function picture(page: Page): Promise<string> {
  const photoId = await newCanvas(page, 320, 200, '#ffffff');
  await addLayer(
    page,
    'layer:shape',
    { shape: 'ellipse', fill: '#3050d0', placement: box(0.15, 0.2, 0.45, 0.6) },
    null,
    photoId,
  );
  return photoId;
}

/** `kind`'s strokes set one more at a time, each drawn before the next. */
async function strokeByStroke(
  page: Page,
  kind: string,
  strokes: Args[],
): Promise<{ photoId: string; stepId: string }> {
  const photoId = await picture(page);
  const added = await addLayer(
    page,
    `layer:${kind}`,
    { strokes: strokes.slice(0, 1) },
    null,
    photoId,
  );
  const stepId = added.stepId as string;
  for (let n = 2; n <= strokes.length; n++) {
    await setValues(
      page,
      stepId,
      { strokes: strokes.slice(0, n) },
      null,
      photoId,
    );
    // Drawn now, over the strokes before kept.
    await colorsAt(page, [[0.5, 0.5]], photoId);
  }
  return { photoId, stepId };
}

/** `kind`'s strokes all at once, on a photo of their own, with `apart` set. */
async function allAtOnce(
  page: Page,
  kind: string,
  strokes: Args[],
  apart: Args,
): Promise<string> {
  const photoId = await picture(page);
  await addLayer(page, `layer:${kind}`, { strokes, ...apart }, null, photoId);
  return photoId;
}

test('paint drawn stroke by stroke is what all its strokes draw at once', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const painted = await strokeByStroke(page, 'paint', PAINT);
  // With no symmetry its center moves nothing: drawn from nothing.
  const fresh = await allAtOnce(page, 'paint', PAINT, { symmetryX: 40 });
  const shown = await pixelsOf(page, painted.photoId);
  expect(shown).toBe(await pixelsOf(page, fresh));

  // An earlier stroke changed: drawn again from before it, as from nothing.
  const changed = PAINT.map((each, i) =>
    i === 3 ? { ...each, color: '#101010', size: 20 } : each,
  );
  await setValues(
    page,
    painted.stepId,
    { strokes: changed },
    null,
    painted.photoId,
  );
  const again = await allAtOnce(page, 'paint', changed, { symmetryX: 41 });
  const redrawn = await pixelsOf(page, painted.photoId);
  expect(redrawn).not.toBe(shown);
  expect(redrawn).toBe(await pixelsOf(page, again));
});

test('a clone stamp drawn stroke by stroke is what all its strokes draw at once', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const strokes = Array.from({ length: 10 }, (_, i) => ({
    ...stroke(i),
    erase: i === 7,
    color: null,
    from: [0.3 + (i % 3) / 10, 0.45],
  }));
  const cloned = await strokeByStroke(page, 'clone', strokes);
  // Another photo: another picture to copy from, so drawn from nothing.
  const fresh = await allAtOnce(page, 'clone', strokes, {});
  expect(await pixelsOf(page, cloned.photoId)).toBe(
    await pixelsOf(page, fresh),
  );
});
