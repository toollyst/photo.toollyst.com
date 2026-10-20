import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  photoOf,
  start,
  undo,
} from './agent';

/*
 * Camera RAW, as an agent does it: a RAW photo developed again from the
 * camera's data, so a highlight the opened picture rolled off near white
 * comes back. LibRaw is a stand-in: a 40 × 40 scene at 5% light with a
 * 2 × 2 patch four times as bright (too few pixels to set the exposure,
 * so it opens near white).
 */

async function standInLibRaw(page: Page) {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/libraw-wasm@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `export default async function create() {
  return {
    LibRaw: class {
      open() {}
      imageData() {
        const side = 40;
        const data = new Uint16Array(side * side * 3);
        for (let y = 0; y < side; y++) {
          for (let x = 0; x < side; x++) {
            const patch = (x === 20 || x === 21) && (y === 20 || y === 21);
            data.fill(Math.round((patch ? 0.2 : 0.05) * 65535), (y * side + x) * 3, (y * side + x) * 3 + 3);
          }
        }
        return { width: side, height: side, colors: 3, bits: 16, data };
      }
    },
  };
}`,
      }),
    );
}

/** The patch and the scene, in the finished picture. */
const POINTS: [number, number][] = [
  [0.5125, 0.5125],
  [0.1, 0.1],
];

const linear = (byte: number) => ((byte / 255 + 0.055) / 1.055) ** 2.4;

test('Camera RAW brings back from the camera data what the opened picture rolled off, and undo takes it back', async ({
  page,
}) => {
  await standInLibRaw(page);
  await start(page);
  await openImage(page, {
    name: 'scene.arw',
    mimeType: 'image/x-raw',
    buffer: Buffer.from('not really a raw'),
  });
  const [opened] = await colorsAt(page, POINTS);
  expect(opened[0]).toBeGreaterThan(240);

  const { stepId } = await addLayer(page, 'layer:raw', { exposure: -2 });
  const [patch, scene] = await colorsAt(page, POINTS);
  expect(patch[0]).toBeLessThan(200);
  // The patch in its own light again: four times the scene's.
  expect(linear(patch[0]) / linear(scene[0])).toBeCloseTo(4, 0);
  const read = await photoOf(page, null, stepId as string);
  expect(JSON.stringify(read)).toContain('layer:raw');

  // Warmer: more red than blue in the gray scene.
  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: { temperature: 60 },
    props: null,
  });
  const [, warm] = await colorsAt(page, POINTS);
  expect(warm[0]).toBeGreaterThan(warm[2] + 10);

  await undo(page);
  await undo(page);
  const [back] = await colorsAt(page, POINTS);
  expect(back[0]).toBeGreaterThan(240);
});
