import { expect, stubAgPsd, test } from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  exported,
  newCanvas,
  openImage,
  output,
  type Point,
  photoOf,
  setValues,
  start,
  textOf,
} from './agent';

/*
 * Several effects of a kind on a layer, hidden ones and the light they
 * share (docs/build/items/S-71.md), as an agent sets them, in pixels.
 */

test('strokes and shadows, more than one of each, the upper over the lower; hidden, none', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  const { layerId } = await addLayer(page, 'layer:shape', {
    fill: '#000000',
    placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 },
  });
  const plain = {
    styleShadowOpacity: 100,
    styleShadowSize: 0,
    styleShadowBlend: 'source-over',
    styleShadowAngle: 180,
  };
  await setValues(page, layerId as string, {
    // 4 px of green over 10 px of red, both outside.
    styleStroke: true,
    styleStrokeWidth: 2,
    styleStrokeColor: '#00ff00',
    styleShadow: true,
    ...plain,
    styleShadowColor: '#0000ff',
    styleShadowDistance: 20,
    styleMore: [
      {
        of: 'styleStroke',
        values: { styleStrokeWidth: 5, styleStrokeColor: '#ff0000' },
      },
      {
        of: 'styleShadow',
        values: {
          ...plain,
          styleShadowAngle: 0,
          styleShadowColor: '#ffff00',
          styleShadowDistance: 20,
        },
      },
    ],
  });
  const seen = (...xs: number[]) =>
    colorsAt(
      page,
      xs.map((x): [number, number] => [x / 200, 0.5]),
    );
  // From the shape's right edge at 120: green, red, then the shadow of it all.
  await expect
    .poll(() => seen(122, 127, 145, 55, 195))
    .toEqual([
      [0, 255, 0],
      [255, 0, 0],
      [0, 0, 255],
      [255, 255, 0],
      [255, 255, 255],
    ]);
  await setValues(page, layerId as string, {
    styleStrokeHidden: true,
    styleShadowHidden: true,
  });
  await expect
    .poll(() => seen(122, 145, 55))
    .toEqual([
      [255, 0, 0],
      [255, 255, 255],
      [255, 255, 0],
    ]);
  await setValues(page, layerId as string, { styleHidden: true });
  await expect
    .poll(() => seen(122, 55))
    .toEqual([
      [255, 255, 255],
      [255, 255, 255],
    ]);
  // Written wrong, it is said what is.
  const refused = await call(page, 'set_values', {
    stepId: layerId,
    values: { styleMore: [{ of: 'styleStroke', values: { width: 3 } }] },
  }).catch((error: Error) => ({ error: error.message }));
  expect(JSON.stringify(refused)).toContain('not a value of styleStroke');
});

test('a stroke goes round a shape, not round what shows of its fill, in its mask too', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  const { layerId } = await addLayer(page, 'layer:shape', {
    // Red to nothing, from its left to its right.
    fillStyle: 'gradient',
    fill: '#ff0000',
    fillEnd: 'transparent',
    fillAngle: 0,
    placement: { x: 0.3, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
  });
  await setValues(page, layerId as string, {
    styleStroke: true,
    styleStrokeWidth: 5,
    styleStrokeColor: '#0000ff',
  });
  const seen = (...xs: number[]) =>
    colorsAt(
      page,
      xs.map((x): [number, number] => [x / 200, 0.5]),
    );
  const near = (color: readonly number[]) =>
    color.map((each) => Math.round(each / 40));
  // Blue on both sides, and white shows through where the red has gone.
  await expect
    .poll(async () => (await seen(55, 145, 138, 155)).map(near))
    .toEqual(
      [
        [0, 0, 255],
        [0, 0, 255],
        [255, 249, 249],
        [255, 255, 255],
      ].map(near),
    );
  // Inside it: over what is clear there as over what is not.
  await setValues(page, layerId as string, { styleStrokePosition: 'inside' });
  await expect
    .poll(async () => (await seen(55, 65, 135, 145)).map(near))
    .toEqual(
      [
        [255, 255, 255],
        [0, 0, 255],
        [0, 0, 255],
        [255, 255, 255],
      ].map(near),
    );
});

test('a Photoshop file keeps them all, the hidden and the shared light too, and the same picture', async ({
  page,
}) => {
  await stubAgPsd(page);
  await start(page);
  await newCanvas(page, 240, 160, '#cfd8e6');
  const { layerId } = await addLayer(page, 'layer:shape', {
    // An ellipse comes back as a path all but on it, another edge.
    shape: 'rect',
    fill: '#2060c0',
    placement: { x: 0.3, y: 0.25, width: 0.4, height: 0.5, rotation: 0 },
  });
  await setValues(page, layerId as string, {
    styleStroke: true,
    styleStrokeWidth: 1.25,
    styleStrokeColor: '#ffffff',
    styleShadow: true,
    styleShadowGlobal: true,
    styleShadowSize: 5,
    styleShadowDistance: 5,
    styleInnerShadow: true,
    styleInnerShadowGlobal: true,
    styleInnerShadowHidden: true,
    styleOverlay: true,
    styleOverlayOpacity: 40,
    styleMore: [
      {
        of: 'styleStroke',
        values: { styleStrokeWidth: 3.75, styleStrokeColor: '#e04020' },
      },
      {
        of: 'styleShadow',
        values: {
          styleShadowAngle: -60,
          styleShadowColor: '#208040',
          styleShadowDistance: 7.5,
          styleShadowSize: 2.5,
        },
      },
    ],
  });
  // Every other pixel, through its middle.
  const grid = Array.from(
    { length: 120 * 80 },
    (_, i): Point => [
      ((i % 120) * 2 + 0.5) / 240,
      (Math.floor(i / 120) * 2 + 0.5) / 160,
    ],
  );
  const before = await output(page, grid);
  const file = await exported(page, { format: 'psd' });
  await openImage(page, {
    name: 'effects.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: file.bytes,
  });
  const read = textOf(await photoOf(page, null, 'layers'));
  for (const kept of [
    'styleInnerShadowHidden',
    'styleShadowGlobal',
    'styleMore',
  ]) {
    expect(read).toContain(kept);
  }
  const after = await output(page, grid);
  expect([after.width, after.height]).toEqual([before.width, before.height]);
  let most = 0;
  for (const [i, color] of before.pixels.entries()) {
    for (const [k, value] of color.entries()) {
      most = Math.max(most, Math.abs(value - after.pixels[i][k]));
    }
  }
  expect(most).toBeLessThanOrEqual(1);
});
