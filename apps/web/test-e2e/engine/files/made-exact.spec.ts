import type { Page } from '@playwright/test';

import { expect, pixelPng, type TestFile, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  openImage,
  type Point,
  start,
} from '../agent';

/*
 * A brush and a pattern an agent makes of a picture are its own pixels:
 * nothing is drawn smaller, blurred or squeezed on the way.
 */

/** Grain with no two neighbours alike: whatever blurs it shows. */
const grainAt = (x: number, y: number) =>
  (Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 13) % 250;

const grain = (side: number): TestFile => ({
  name: 'grain.png',
  mimeType: 'image/png',
  buffer: pixelPng(side, side, (x, y) => {
    const gray = grainAt(x, y);
    return [gray, gray, gray];
  }),
});

/** Every ninth pixel or so of a picture `side` wide, all over it. */
const some = (side: number) =>
  Array.from({ length: Math.floor((side * side) / 97) }, (_, i) => {
    const at = i * 97;
    return [at % side, Math.floor(at / side)] as const;
  });

/** The grays a photo shows at some of its pixels. */
const graysAt = async (
  page: Page,
  side: number,
  at: readonly (readonly [number, number])[],
) =>
  (
    await colorsAt(
      page,
      at.map(([x, y]): Point => [(x + 0.5) / side, (y + 0.5) / side]),
    )
  ).map(([gray]) => gray);

test('a brush made of a picture has its pixels, one for one', async ({
  page,
}) => {
  const side = 600;
  await start(page);
  await openImage(page, grain(side));
  const made = await call(page, 'swatches', {
    photoId: null,
    kind: 'brush',
    action: 'set',
    id: null,
    name: 'Grain',
    swatch: null,
    style: null,
    to: { picture: true },
  });
  expect(made.id).toEqual(expect.any(String));
  // One dab as large as it was made, black, over white.
  await addLayer(page, 'layer:fill', { color: '#ffffff' });
  await call(page, 'paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: { preset: 'Grain' },
    strokes: [
      {
        points: [0.5, 0.5],
        size: 100,
        color: '#000000',
        erase: null,
        pressure: null,
      },
    ],
  });
  const at = some(side);
  const grays = await graysAt(page, side, at);
  const off = at.map(([x, y], i) => Math.abs(grays[i] - grainAt(x, y)));
  expect(Math.max(...off)).toBeLessThanOrEqual(1);
});

test('a pattern made of a picture has its pixels, one for one', async ({
  page,
}) => {
  const side = 256;
  const tile = side / 2;
  await start(page);
  await openImage(page, grain(side));
  await call(page, 'select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy: [0, 0, 0.5, 0.5],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });
  await call(page, 'define_pattern', { photoId: null, from: null, into: null });
  await call(page, 'selection', {
    photoId: null,
    action: 'deselect',
    ids: null,
    amount: null,
    color: null,
    refine: null,
  });
  const at = some(side);
  const want = at.map(([x, y]) => grainAt(x % tile, y % tile));
  expect(await graysAt(page, side, at)).toEqual(want);

  // The same grain given as a file, and put on a shape.
  const shape = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 1, 1),
  });
  await call(page, 'swatches', {
    photoId: null,
    kind: 'pattern',
    action: 'apply',
    id: null,
    name: null,
    swatch: null,
    style: null,
    to: { layers: [shape.stepId] },
    pattern: {
      picture: `data:image/png;base64,${grain(tile).buffer.toString('base64')}`,
      size: 50,
    },
  });
  expect(await graysAt(page, side, at)).toEqual(want);
});
