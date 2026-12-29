import { callTool, expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  setValues,
  start,
} from './agent';

/*
 * How layers mix beyond their blend modes: a layer that passes through
 * (Photoshop's Pass Through for a group), and an opacity mask
 * (Illustrator's), a clip by another layer's brightness.
 */

test('a layer passes its blend modes through to what is under it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#808080',
    placement: box(0, 0, 1, 1),
  });
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  // Another thing with it on its layer, off to the side: alone there, its
  // blend would be how the layer itself is laid.
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: { fill: '#ffffff', placement: box(1.2, 0, 0.1, 0.1) },
      layerId: red.layerId,
    },
    'auto',
  );
  await setValues(page, red.stepId as string, { blend: 'multiply' });
  // On that layer, multiply has nothing under it to darken.
  let [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(left, [255, 0, 0])).toBe(true);
  expect(near(right, [128, 128, 128], 2)).toBe(true);

  await call(page, 'layer', {
    photoId: null,
    id: red.layerId,
    action: 'pass_through',
    with: null,
    name: null,
  });
  [left, right] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(left, [128, 0, 0], 2)).toBe(true);
  expect(near(right, [128, 128, 128], 2)).toBe(true);

  await call(page, 'layer', {
    photoId: null,
    id: red.layerId,
    action: 'isolate',
    with: null,
    name: null,
  });
  [left] = await colorsAt(page, [[0.25, 0.5]]);
  expect(near(left, [255, 0, 0])).toBe(true);
});

test('the only thing on a layer mixes with what is under that layer', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#808080');
  const shape = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#808080',
    blend: 'multiply',
    placement: box(0, 0, 1, 1),
  });
  let [color] = await colorsAt(page, [[0.5, 0.5]]);
  expect(near(color, [64, 64, 64], 2)).toBe(true);
  // The pixels it is made into are laid as it was.
  await call(page, 'layer', {
    photoId: null,
    id: shape.layerId,
    action: 'rasterize',
    with: null,
    name: null,
  });
  [color] = await colorsAt(page, [[0.5, 0.5]]);
  expect(near(color, [64, 64, 64], 2)).toBe(true);
});

test('an opacity mask shows a layer as much as another is light', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 1, 1),
  });
  // Black at the left to white at the right.
  const ramp = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fillStyle: 'gradient',
    fill: '#000000',
    fillEnd: '#ffffff',
    fillAngle: 0,
    placement: box(0, 0, 1, 1),
  });
  await call(page, 'clip', {
    photoId: null,
    ids: [red.layerId],
    by: ramp.layerId,
    hide: true,
    brightness: true,
  });
  const [dark, middle, light] = await colorsAt(page, [
    [0.02, 0.5],
    [0.5, 0.5],
    [0.98, 0.5],
  ]);
  expect(near(dark, [255, 255, 255], 8)).toBe(true);
  expect(near(light, [255, 0, 0], 8)).toBe(true);
  expect(middle[0]).toBe(255);
  expect(middle[1]).toBeGreaterThan(90);
  expect(middle[1]).toBeLessThan(165);

  // By its shape alone, the whole ramp shows the red.
  await call(page, 'clip', {
    photoId: null,
    ids: [red.layerId],
    by: ramp.layerId,
    hide: true,
    brightness: false,
  });
  const [left] = await colorsAt(page, [[0.02, 0.5]]);
  expect(near(left, [255, 0, 0])).toBe(true);
});

test('the 8-bit engine says it lacks a mode only the GPU engine has, not drawing it as Normal (RT-135)', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 100, 100, '#ffffff');
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 1, 1),
  });
  await setValues(page, red.stepId as string, { blend: 'linear-burn' });
  // Not drawn at all: as Normal it would be red.
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([255, 255, 255]);
  // Told once the photo's own run has come to it.
  await expect
    .poll(async () => {
      const read = { photoId: null, detail: null };
      return (await call(page, 'get_photo', read)).failed;
    })
    .toEqual([
      {
        layerId: red.layerId,
        error:
          'Linear burn blends only in the 32-bit engine, which isn’t on yet.',
      },
    ]);
});
