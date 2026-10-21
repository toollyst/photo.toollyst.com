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
 * Photoshop's Equalize, HDR Toning, Shadows/Highlights' tonal width and
 * Exposure.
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

/** A picture dark on the left half, light on the right. */
async function halves(
  page: Parameters<typeof start>[0],
  dark: string,
  light: string,
) {
  await start(page);
  await newCanvas(page, 200, 100, dark);
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: light,
    placement: box(0.5, 0, 0.5, 1),
  });
  await call(page, 'select', { photoId: null, id: 'output' });
}

const SIDES: [number, number][] = [
  [0.25, 0.5],
  [0.75, 0.5],
];

test('equalize spreads two levels to black and white', async ({ page }) => {
  await halves(page, '#646464', '#8c8c8c');
  const { stepId } = await addLayer(page, 'layer:equalize', {});
  const [left, right] = await colorsAt(page, SIDES);
  expect(near(left, [0, 0, 0], 2)).toBe(true);
  expect(near(right, [255, 255, 255], 2)).toBe(true);
  await setValues(page, stepId as string, { amount: 0 });
  const [plain] = await colorsAt(page, SIDES);
  expect(near(plain, [0x64, 0x64, 0x64])).toBe(true);
});

test('HDR toning brings dark and light areas closer', async ({ page }) => {
  await halves(page, '#282828', '#c8c8c8');
  const [before, beforeLight] = await colorsAt(page, SIDES);
  await addLayer(page, 'layer:hdr-toning', { gamma: 0.4, detail: 0 });
  const [left, right] = await colorsAt(page, SIDES);
  expect(right[0] - left[0]).toBeLessThan(beforeLight[0] - before[0] - 30);
});

test('Shadows reaches as far up as its tone asks', async ({ page }) => {
  await start(page);
  await newCanvas(page, 100, 100, '#505050');
  const { stepId } = await addLayer(page, 'layer:tone', {
    shadows: 100,
    shadowsTone: 0,
  });
  const [narrow] = await colorsAt(page, [[0.5, 0.5]]);
  expect(Math.abs(narrow[0] - 0x50)).toBeLessThanOrEqual(1);
  await setValues(page, stepId as string, { shadowsTone: 100 });
  const [wide] = await colorsAt(page, [[0.5, 0.5]]);
  expect(wide[0]).toBeGreaterThan(0x50 + 20);
});

test('Exposure’s offset lifts the shadows and hardly the highlights; a stop doubles the light', async ({
  page,
}) => {
  await halves(page, '#0a0a0a', '#e6e6e6');
  const { stepId } = await addLayer(page, 'layer:exposure', { offset: 0.02 });
  const [dark, light] = await colorsAt(page, SIDES);
  expect(dark[0], `${dark}`).toBeGreaterThan(35);
  expect(light[0], `${light}`).toBeLessThan(0xe6 + 5);
  await setValues(page, stepId as string, { offset: 0, exposure: 1 });
  const [, doubled] = await colorsAt(page, SIDES);
  expect(doubled[0], `${doubled}`).toBeGreaterThan(250);
});
