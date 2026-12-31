import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  start,
  undo,
} from '../agent';

/*
 * Illustrator's Mockup: a layer's art put on something in the photo at
 * four corners, multiplied with what is under it and moved by its folds
 * (a Displace reading the picture under it). The parts are checked in the
 * doc's and engine's Vitest; here the worker draws them together.
 */

/** A white canvas, its left half gray, and a small red label at its left. */
async function scene(page: Parameters<typeof start>[0]) {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#808080',
    placement: box(0, 0, 0.5, 1),
  });
  const art = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.05, 0.1, 0.1, 0.2),
  });
  return art.layerId as string;
}

const mockup = (page: Parameters<typeof start>[0], id: string, strength = 0) =>
  call(page, 'reshape', {
    photoId: null,
    ids: [id],
    flip: null,
    skew: null,
    // 120–280 px across, 60–140 down: over the gray and the white.
    corners: [0.3, 0.3, 0.7, 0.3, 0.7, 0.7, 0.3, 0.7],
    warp: null,
    plane: null,
    mockup: { strength },
  });

test('a mockup puts the art on its corners, shaded by what is under it', async ({
  page,
}) => {
  const art = await scene(page);
  const made = await mockup(page, art);
  expect(made.layerId).toBeTruthy();
  const [left, gone, onGray, onWhite] = await colorsAt(page, [
    [0.1, 0.2],
    [0.2, 0.5],
    [0.4, 0.5],
    [0.6, 0.5],
  ]);
  // Gone from where it was; gray beside it.
  expect(left).toEqual([128, 128, 128]);
  expect(gone).toEqual([128, 128, 128]);
  // Multiplied: darker on the gray, its own red on the white.
  expect(onGray[0]).toBeGreaterThan(115);
  expect(onGray[0]).toBeLessThan(140);
  expect(onGray[1]).toBeLessThan(10);
  expect(onWhite).toEqual([255, 0, 0]);
});

test('a mockup’s folds move the art by how the picture under differs from its average', async ({
  page,
}) => {
  const art = await scene(page);
  await mockup(page, art);
  const flat = await colorsAt(page, [
    [0.33, 0.5],
    [0.68, 0.5],
  ]);
  expect(flat[0][1]).toBeLessThan(10);
  expect(flat[1]).toEqual([255, 0, 0]);
  await undo(page);
  await mockup(page, art, 40);
  // The gray half is darker than the average: the art there reads to its
  // left, so its left edge comes in; the white half reads to its right,
  // so its right edge comes in too. What they leave shows what is under.
  const [leftEdge, rightEdge, middle] = await colorsAt(page, [
    [0.33, 0.5],
    [0.68, 0.5],
    [0.55, 0.5],
  ]);
  expect(leftEdge).toEqual([128, 128, 128]);
  expect(rightEdge).toEqual([255, 255, 255]);
  expect(middle).toEqual([255, 0, 0]);
});
