import { expect, test } from '../fixtures';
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
 * Lightroom's parametric tone curve (four ranges of tones) and Point
 * Color, Photoshop's Replace Color: one color moved, the rest left alone.
 */

test('the parametric curve moves its own range of tones', async ({ page }) => {
  await start(page);
  await newCanvas(page, 300, 100, '#1e1e1e');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#808080',
    placement: box(1 / 3, 0, 1 / 3, 1),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#e6e6e6',
    placement: box(2 / 3, 0, 1 / 3, 1),
  });
  const ROW: [number, number][] = [
    [1 / 6, 0.5],
    [0.5, 0.5],
    [5 / 6, 0.5],
  ];
  // Over the whole picture, not on the last shape's layer.
  await call(page, 'select', { photoId: null, id: 'output' });
  const { stepId } = await addLayer(page, 'layer:curve', { shadows: 100 });
  const [dark, middle, light] = await colorsAt(page, ROW);
  expect(dark[0]).toBeGreaterThan(0x1e + 12);
  expect(Math.abs(middle[0] - 0x80)).toBeLessThanOrEqual(4);
  expect(light[0]).toBe(0xe6);

  await setValues(page, stepId as string, { shadows: 0, highlights: -100 });
  const [dark2, , light2] = await colorsAt(page, ROW);
  expect(dark2[0]).toBe(0x1e);
  expect(light2[0]).toBeLessThan(0xe6 - 8);
});

test('point color turns one color and leaves the others', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 100, '#2850c8');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#c86432',
    placement: box(0, 0, 0.5, 1),
  });
  await call(page, 'select', { photoId: null, id: 'output' });
  const { stepId } = await addLayer(page, 'layer:point-color', {
    color: '#c86432',
    saturation: -100,
  });
  const [orange, blue] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(Math.max(...orange) - Math.min(...orange)).toBeLessThanOrEqual(6);
  expect(near(blue, [0x28, 0x50, 0xc8], 2)).toBe(true);

  // Picking the blue instead moves the blue.
  await setValues(page, stepId as string, {
    color: '#2850c8',
    saturation: 0,
    hue: 180,
  });
  const [orange2, blue2] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(orange2, [0xc8, 0x64, 0x32], 2)).toBe(true);
  expect(blue2[0]).toBeGreaterThan(blue2[2]);
});
