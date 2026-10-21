import { initializeCanvas, type Psd, readPsd } from 'ag-psd';

import { callTool, expect, stubAgPsd, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  photoOf,
  setValues,
  start,
  undo,
} from './agent';

/*
 * Photoshop's Global Light: the shadows of every layer set to use it turn
 * with the document's light, and the light goes into a Photoshop file.
 */

initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

const light = (page: Parameters<typeof call>[0], angle: number) =>
  call(page, 'guides', {
    photoId: null,
    action: 'settings',
    guides: null,
    layout: null,
    ids: null,
    grid: null,
    settings: { light: { angle } },
    perspective: null,
  });

const dark = (color: number[]) => Math.max(...color) < 40;
const white = (color: number[]) => Math.min(...color) > 230;

test('every shadow using the global light turns with it', async ({ page }) => {
  await stubAgPsd(page);
  await start(page);
  await newCanvas(page, 400, 400);
  const layers: string[] = [];
  // Two blue squares, 40–160 and 240–360 px across, 140–260 down.
  for (const x of [0.1, 0.6]) {
    const { layerId } = (await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#0000ff',
      placement: box(x, 0.35, 0.3, 0.3),
    })) as { layerId: string };
    // A hard shadow 40 px from it.
    await setValues(page, layerId, {
      styleShadow: true,
      styleShadowOpacity: 100,
      styleShadowAngle: 45,
      styleShadowDistance: 10,
      styleShadowSize: 0,
      styleShadowGlobal: true,
    });
    layers.push(layerId);
  }
  // Turned to the document's light (120°): down and to the right.
  const points: [number, number][] = [
    [0.05, 0.5],
    [0.55, 0.5],
    [0.425, 0.7],
  ];
  let [leftOfOne, leftOfTwo, belowRight] = await colorsAt(page, points);
  expect(white(leftOfOne), `${leftOfOne}`).toBe(true);
  expect(white(leftOfTwo), `${leftOfTwo}`).toBe(true);
  expect(dark(belowRight), `${belowRight}`).toBe(true);

  // Light from the right: both shadows fall to the left.
  await light(page, 0);
  [leftOfOne, leftOfTwo, belowRight] = await colorsAt(page, points);
  expect(dark(leftOfOne), `${leftOfOne}`).toBe(true);
  expect(dark(leftOfTwo), `${leftOfTwo}`).toBe(true);
  expect(white(belowRight), `${belowRight}`).toBe(true);
  const read = await photoOf(page, null, layers[1]);
  expect(JSON.stringify(read)).toContain('"styleShadowAngle":0');

  // Into a Photoshop file: the light, and the shadows using it.
  const exported = (await callTool(page, 'export', {
    photoId: null,
    saveFor: 'original',
    format: 'psd',
  })) as { content: { resource?: { blob: string } }[] };
  const psd: Psd = readPsd(
    Buffer.from(exported.content[0].resource?.blob ?? '', 'base64'),
    { skipLayerImageData: true, skipCompositeImageData: true },
  );
  expect(psd.imageResources?.globalAngle).toBe(0);
  const shadows = (psd.children ?? []).flatMap(
    (layer) => layer.effects?.dropShadow ?? [],
  );
  expect(shadows.length).toBeGreaterThan(0);
  for (const shadow of shadows) expect(shadow.useGlobalLight).toBe(true);

  // One undo takes the light back.
  await undo(page);
  [leftOfOne] = await colorsAt(page, points);
  expect(white(leftOfOne), `${leftOfOne}`).toBe(true);
});
