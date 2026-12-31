import { expect, test } from '../fixtures';
import { start } from './agent';
import { gpuTimeout } from './gpu-gates';

/*
 * P7's ways out of the GPU engine (docs/high-bit-pipeline.md §5, WP4a and
 * WP5a), not yet wired into the pipeline: the files made from a `Picture`
 * against those the 8-bit engine makes from the same 8-bit input, and
 * exactly on floats. `render/bench/bench-files.ts` says what each case is.
 */

type Hook = {
  __photoE2E: {
    parityPart(
      part: string,
      width: number,
      height: number,
    ): Promise<Record<string, number>>;
  };
};

test('the GPU engine writes the files the 8-bit engine writes, by box (P7 WP4a)', async ({
  page,
}) => {
  gpuTimeout(240_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('encode', 512, 384),
  );
  // From the same 8-bit input, on an opaque photo and a see-through
  // layer: our own writers' files (TIFF 8, 16 and 32, GIF, PNG-8, PNG 16,
  // OpenEXR, a profile's TIFF) byte for byte the same; the browser's
  // files the same levels on the photo, a level apart at most where
  // the canvas premultiplies; the same notes; a JPEG's matte (blended in
  // floats, then dithered) within the canvas's rounding; a size fit
  // under its size, said the same way. Floats saved deep keep their own
  // values (32-bit TIFF, 16-bit PNG). An 8-bit picture dithered in bands
  // keeps every byte. Pieces, PDF pages and a vector file's pictures, a
  // box copied out each, the same as the 8-bit engine's.
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(53);
  for (const [what, value] of Object.entries(apart)) {
    if (
      what.startsWith('files differ ') ||
      what.startsWith('notes differ ') ||
      what.startsWith('fit over ') ||
      what.startsWith('base differs ') ||
      what.startsWith('cut ') ||
      what === 'pieces files differ' ||
      what === 'pdf differs' ||
      what === 'bytes off banded dither' ||
      what === 'float png 16 levels off'
    ) {
      expect
        .soft(value, what)
        .toBe(what === 'cut smaller than the picture' ? 1 : 0);
    } else if (what.startsWith('levels off ')) {
      if (what.endsWith(' opaque')) expect.soft(value, what).toBe(0);
      else if (what.startsWith('levels off png ')) {
        expect.soft(value, what).toBeLessThanOrEqual(1);
      }
    } else if (what.startsWith('gpu matte ')) {
      expect
        .soft(value, what)
        .toBeLessThanOrEqual(what.endsWith(' opaque') ? 0 : 2);
    } else if (what.startsWith('fit notes alike ')) {
      expect.soft(value, what).toBe(1);
    }
  }
  expect.soft(apart['float tiff 32 off']).toBeLessThanOrEqual(1);
  expect.soft(apart['banded dither bands']).toBeGreaterThan(1);
  expect.soft(apart.pieces).toBe(3);
  expect.soft(apart['pdf pages']).toBe(2);
});

test('the GPU engine bakes, keeps areas and traces from its floats, by box (P7 WP5a)', async ({
  page,
}) => {
  gpuTimeout(180_000);
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityPart('bake', 512, 384),
  );
  // A bake of floats past 0–1 and a float mask's alpha keep every bit in
  // their files and back up as an asset's picture (a mask as alpha over
  // black). From the same 8-bit input as the 8-bit engine: the same box
  // and the same file word for word; only what is inside an area within
  // the canvas's rounding as it shows; an area's bounds and file the
  // same; nothing drawn is no file. A trace's bytes are the canvas's for
  // an 8-bit picture, rounded and never dithered for floats (a flat gray
  // between two levels is one color).
  console.log(JSON.stringify(apart));
  expect(Object.keys(apart)).toHaveLength(17);
  for (const [what, value] of Object.entries(apart)) {
    if (
      what.endsWith(' words off') ||
      what.endsWith(' differs') ||
      what.endsWith(' differ') ||
      what.startsWith('trace bytes off ')
    ) {
      expect.soft(value, what).toBe(0);
    }
  }
  expect.soft(apart['bake past white box']).toBe(1);
  expect.soft(apart['area float samples']).toBe(1);
  expect.soft(apart['bake inside shown off']).toBeLessThanOrEqual(2);
  expect.soft(apart['area empty']).toBe(1);
  expect.soft(apart['bake empty']).toBe(1);
  expect.soft(apart['trace colors on flat']).toBe(1);
});
