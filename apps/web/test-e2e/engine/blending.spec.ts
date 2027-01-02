import { callTool, expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  output,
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

test('blends by the modes the canvas doesn’t have, at once and at part strength (R-01)', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 100, 100, '#808080');
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff4000',
    placement: box(0, 0, 1, 1),
  });
  const set = (values: Record<string, unknown>) =>
    setValues(page, red.stepId as string, values);
  const seen = async () => (await colorsAt(page, [[0.5, 0.5]]))[0];
  for (const [blend, color] of [
    ['linear-burn', [128, 0, 0]],
    ['darker-color', [255, 64, 0]],
    ['linear-dodge', [255, 192, 128]],
    ['lighter-color', [128, 128, 128]],
    ['vivid-light', [255, 1, 0]],
    ['linear-light', [255, 1, 0]],
    ['pin-light', [255, 128, 0]],
    ['hard-mix', [255, 0, 0]],
    ['subtract', [0, 64, 128]],
    ['divide', [128, 255, 255]],
  ] as const) {
    await set({ blend });
    expect(near(await seen(), [...color], 2), blend).toBe(true);
  }
  await set({ blend: 'linear-burn', opacity: 50 });
  expect(near(await seen(), [128, 64, 64], 2)).toBe(true);
  // Half of a dissolved layer's pixels show it whole, the others not at all.
  await set({ blend: 'dissolve', opacity: 50 });
  const spots = await colorsAt(
    page,
    Array.from({ length: 100 }, (_, k) => [
      (5 * (k % 10) + 20.5) / 100,
      (5 * Math.floor(k / 10) + 20.5) / 100,
    ]),
  );
  const shown = spots.filter((spot) => near(spot, [255, 64, 0], 2)).length;
  const hidden = spots.filter((spot) => near(spot, [128, 128, 128], 2)).length;
  expect(shown + hidden).toBe(100);
  expect(shown).toBeGreaterThan(30);
  expect(shown).toBeLessThan(70);
  expect(
    (await call(page, 'get_photo', { photoId: null, detail: null })).failed ??
      [],
  ).toEqual([]);
});

test('an adjustment leaves what is see-through as see-through as it was (R-01)', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 100, 100, 'transparent');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff400080',
    placement: box(0, 0, 1, 1),
  });
  const seen = async () => (await output(page, [[0.5, 0.5]])).pixels[0];
  expect(near(await seen(), [255, 64, 0, 128], 2)).toBe(true);
  const invert = await addLayer(page, 'layer:filter', {
    look: 'invert',
    amount: 100,
  });
  expect(near(await seen(), [0, 191, 255, 128], 2)).toBe(true);
  const set = (values: Record<string, unknown>) =>
    setValues(page, invert.stepId as string, values);
  // At part strength, blended and in its mask too.
  await set({ opacity: 50 });
  expect(near(await seen(), [128, 128, 128, 128], 3)).toBe(true);
  await set({ opacity: 100, blend: 'multiply' });
  expect(near(await seen(), [0, 48, 0, 128], 3)).toBe(true);
  await set({ blend: 'source-over', mask: 'rect' });
  expect(near([(await seen())[3]], [128], 2)).toBe(true);
});
