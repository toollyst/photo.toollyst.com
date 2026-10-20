import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  photoOf,
  setValues,
  start,
  textOf,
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

test('a layer clipped by one with a live mask is masked where that one shows', async ({
  page,
}) => {
  await start(page);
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
  const [top, bottom] = await colorsAt(page, [
    [0.5, 0.25],
    [0.5, 0.75],
  ]);
  expect(top[1]).toBeGreaterThan(200);
  expect(top[0]).toBeLessThan(60);
  expect(bottom[0]).toBeGreaterThan(200);
});
