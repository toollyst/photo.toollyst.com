import type { Page } from '@playwright/test';

import { expect, stubVtracer, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  exported,
  newCanvas,
  photoOf,
  setValues,
  start,
  textOf,
  undo,
} from './agent';

/*
 * Lightroom's masks: an adjustment shown only where its live mask is, made
 * of parts added and taken away (a tone range, a radial gradient), worked
 * out again from the picture under it when that changes.
 */

const select = (page: Page, args: Record<string, unknown>) =>
  call(page, 'select_area', {
    photoId: null,
    how: 'add',
    xy: null,
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
    // Live: worked out again as the picture under it changes, not kept.
    follows: true,
    ...args,
  });

const DARK = 0x40;
const LIGHT = 0xc0;

test('a brightening shows on the dark tones only, less a radial gradient, and follows the picture', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#404040');
  const light = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#c0c0c0',
    placement: box(0.5, 0, 0.5, 1),
  });
  const { stepId } = await addLayer(page, 'layer:adjust', { exposure: 100 });
  const id = stepId as string;
  // The dark tones: 0–40% light.
  await select(page, {
    kind: 'range',
    range: 'luminance',
    xy: [0, 40],
    mask: id,
  });
  const [dark, bright] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(dark[0]).toBeGreaterThan(DARK + 40);
  expect(Math.abs(bright[0] - LIGHT)).toBeLessThan(4);

  // A radial gradient taken away in the middle of the dark half.
  await select(page, {
    kind: 'radial',
    how: 'subtract',
    xy: [0.15, 0.3, 0.2, 0.4],
    tolerance: 0,
    mask: id,
  });
  const [middle, edge] = await colorsAt(page, [
    [0.25, 0.5],
    [0.05, 0.1],
  ]);
  expect(Math.abs(middle[0] - DARK)).toBeLessThan(4);
  expect(edge[0]).toBeGreaterThan(DARK + 40);
  const kept = await photoOf(page, null, id);
  expect(textOf(kept)).toContain('"radial"');

  // The picture under it changes: the mask is worked out again.
  await setValues(page, light.stepId as string, { fill: '#303030' });
  const [now] = await colorsAt(page, [[0.75, 0.5]]);
  expect(now[0]).toBeGreaterThan(0x30 + 40);
});

test('a live mask made of a layer’s shape shows only where that layer draws (RT-44)', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#404040');
  const light = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#c0c0c0',
    placement: box(0.5, 0, 0.5, 1),
  });
  const { stepId } = await addLayer(page, 'layer:fill', { color: '#ff0000' });
  // The light layer's shape, drawn alone: not left out (which showed the
  // red everywhere).
  await setValues(page, stepId as string, {
    mask: 'area',
    maskSelection: {
      parts: [{ op: 'add', shape: { kind: 'layer', id: light.stepId } }],
      feather: 0,
      invert: false,
    },
  });
  const [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(Math.abs(left[0] - DARK)).toBeLessThan(4);
  expect(right[0]).toBeGreaterThan(250);
  expect(right[1]).toBeLessThan(5);
});

/**
 * A black picture, white on its top half, a layer of green shown by a live
 * mask (the white it finds under it: Sample All), and red everywhere that one does not
 * show, on top: green on the top half, red on the bottom.
 */
async function greenOverRed(page: Page) {
  await newCanvas(page, 200, 100, '#000000');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0, 0, 1, 0.5),
  });
  // A layer of green, shown by a live mask: the white it finds under it.
  const board = await addLayer(page, 'layer:board');
  const layerId = board.layerId as string;
  await addLayer(page, 'layer:fill', { color: '#00ff00' }, layerId);
  await select(page, {
    kind: 'color',
    how: 'replace',
    xy: [0.5, 0.25],
    tolerance: 10,
    mask: board.stepId,
    // What shows under the green, not the green it draws (RT-35).
    sampleAll: true,
  });
  // Red everywhere that layer does not show (as Sky Replacement lights the
  // ground): its mask is worked out on the picture, not on a clear one.
  const red = await addLayer(page, 'layer:fill', {
    color: '#ff0000',
    mask: 'layer',
    maskLayer: layerId,
    maskInvert: true,
  });
  // On top of everything, not on the green layer (it went where selected).
  await call(page, 'move_into_layer', {
    photoId: null,
    id: red.stepId,
    layerId: null,
  });
  return { green: board, red };
}

test('a layer clipped by one with a live mask is masked where that one shows', async ({
  page,
}) => {
  await start(page);
  await greenOverRed(page);
  const [top, bottom] = await colorsAt(page, [
    [0.5, 0.25],
    [0.5, 0.75],
  ]);
  expect(top[1]).toBeGreaterThan(200);
  expect(top[0]).toBeLessThan(60);
  expect(bottom[0]).toBeGreaterThan(200);
});

const greenTop = (top: number[]) => top[1] > 200 && top[0] < 60;
const redBottom = (bottom: number[]) => bottom[0] > 200 && bottom[1] < 60;

test('a layer clipped by one with a live mask reads it on the picture under that one, not under itself', async ({
  page,
}) => {
  await start(page);
  const { green } = await greenOverRed(page);
  // The green layer's mask is the light tones under it: the white top. Over
  // it the top is green, not light: the red still sees the mask as the green
  // layer does, as Sky Replacement's light on the ground sees the sky's.
  await select(page, {
    kind: 'range',
    how: 'replace',
    range: 'luminance',
    xy: [80, 100],
    tolerance: 0,
    mask: green.stepId,
    sampleAll: true,
  });
  const [top, bottom] = await colorsAt(page, [
    [0.5, 0.25],
    [0.5, 0.75],
  ]);
  expect(greenTop(top)).toBe(true);
  expect(redBottom(bottom)).toBe(true);
});

test('drawn alone, a layer clipped by one with a live mask is masked as in the photo: merged, as SVG, traced', async ({
  page,
}) => {
  await stubVtracer(page);
  await start(page);
  const { green, red } = await greenOverRed(page);

  // As SVG the red layer is a picture of it alone.
  const file = await exported(page, { format: 'svg' });
  const { pixels } = await decode(page, file, [
    [0.5, 0.25],
    [0.5, 0.75],
  ]);
  expect(greenTop(pixels[0])).toBe(true);
  expect(redBottom(pixels[1])).toBe(true);

  // Traced alone: the red it draws on the bottom half.
  const traced = await call(page, 'trace', {
    photoId: null,
    preset: 'logo',
    colors: 2,
    from: red.stepId,
  });
  const fills = (traced.paths as { fill: string }[]).map((path) => path.fill);
  expect(fills.some((fill) => fill.startsWith('#f'))).toBe(true);
  await undo(page);

  // Merged, the two are drawn alone on a clear picture: their masks still
  // look at the picture under them.
  await call(page, 'layer', {
    photoId: null,
    id: red.stepId,
    action: 'merge',
    name: null,
    with: [green.layerId],
  });
  const [top, bottom] = await colorsAt(page, [
    [0.5, 0.25],
    [0.5, 0.75],
  ]);
  expect(greenTop(top)).toBe(true);
  expect(redBottom(bottom)).toBe(true);
});

test('a live mask grown in one box only grows there, fading in at the box’s edge', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#404040');
  const { stepId } = await addLayer(page, 'layer:adjust', { exposure: 100 });
  const id = stepId as string;
  // The middle 80 × 40 pixels (60–140 across).
  await select(page, { kind: 'rect', xy: [0.3, 0.3, 0.4, 0.4], mask: id });
  await call(page, 'selection', {
    photoId: null,
    action: 'expand',
    ids: null,
    amount: 10,
    color: null,
    refine: null,
    box: [0, 0, 0.5, 1],
    layer: id,
  });
  // 10 pixels more on the left (the box), none on the right.
  const [left, right, inside] = await colorsAt(page, [
    [0.27, 0.5],
    [0.73, 0.5],
    [0.5, 0.5],
  ]);
  expect(left[0]).toBeGreaterThan(DARK + 40);
  expect(Math.abs(right[0] - DARK)).toBeLessThan(4);
  expect(Math.abs(inside[0] - left[0])).toBeLessThan(4);
});
