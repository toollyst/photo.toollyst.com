import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  colorsAt,
  exported,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Photoshop's gradient types the canvas has no paint for: angle, reflected
 * and diamond, as a gradient layer and as a layer style's gradient overlay;
 * and noise, as those and as a shape's fill.
 */

const BLACK_TO_WHITE = {
  from: '#000000',
  to: '#ffffff',
  mix: 'source-over',
  reach: 100,
};

const light = (color: number[]) => color[0];

test('angle, reflected and diamond gradient layers', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 200, '#808080');
  const { stepId } = await addLayer(page, 'layer:gradient', {
    ...BLACK_TO_WHITE,
    shape: 'reflected',
    angle: 90,
  });

  // Reflected left to right through the middle: dark there, light both ways.
  const [middle, left, right] = await colorsAt(page, [
    [0.5, 0.5],
    [0.1, 0.5],
    [0.9, 0.5],
  ]);
  expect(light(middle)).toBeLessThan(20);
  expect(light(left)).toBeGreaterThan(80);
  expect(Math.abs(light(left) - light(right))).toBeLessThanOrEqual(3);

  // Diamond from the middle: as light along the sides as on the diagonals
  // at the same sum of distances.
  await setValues(page, stepId as string, { shape: 'diamond', x: 50, y: 50 });
  const [center, side, diagonal] = await colorsAt(page, [
    [0.5, 0.5],
    [0.85, 0.5],
    [0.675, 0.675],
  ]);
  expect(light(center)).toBeLessThan(20);
  expect(light(side)).toBeGreaterThan(50);
  expect(Math.abs(light(side) - light(diagonal))).toBeLessThanOrEqual(4);

  // Angle from the right, clockwise: dark just past the start, lightest
  // just before it, a quarter way round below.
  await setValues(page, stepId as string, { shape: 'angle' });
  const [after, before, below] = await colorsAt(page, [
    [0.9, 0.52],
    [0.9, 0.48],
    [0.5, 0.9],
  ]);
  expect(light(after)).toBeLessThan(20);
  expect(light(before)).toBeGreaterThan(230);
  expect(Math.abs(light(below) - 64)).toBeLessThanOrEqual(12);
});

test('a diamond gradient overlay on a layer', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#808080',
    placement: box(0, 0, 1, 1),
  });
  await setValues(page, layerId as string, {
    styleGradient: true,
    styleGradientFrom: '#000000',
    styleGradientTo: '#ffffff',
    styleGradientStyle: 'diamond',
    styleGradientAngle: 0,
    styleGradientScale: 100,
  });
  const [middle, side, diagonal, corner] = await colorsAt(page, [
    [0.5, 0.5],
    [0.75, 0.5],
    [0.625, 0.625],
    [0.98, 0.98],
  ]);
  expect(light(middle)).toBeLessThan(20);
  expect(Math.abs(light(side) - light(diagonal))).toBeLessThanOrEqual(4);
  expect(light(corner)).toBeGreaterThan(240);
});

test('a noise gradient picks colors at random within its ranges', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 100, '#808080');
  const { stepId } = await addLayer(page, 'layer:gradient', {
    gradientType: 'noise',
    shape: 'linear',
    angle: 90,
    reach: 100,
    mix: 'source-over',
    roughness: 100,
    // Red only, green none, blue low.
    low1: 0,
    high1: 100,
    low2: 0,
    high2: 0,
    low3: 0,
    high3: 20,
  });
  const row = () =>
    colorsAt(
      page,
      Array.from({ length: 40 }, (_, k): [number, number] => [
        0.05 + (k / 40) * 0.9,
        0.5,
      ]),
    );
  const first = await row();
  expect(first.every(([, g, b]) => g <= 2 && b <= 55)).toBe(true);
  // Rough: the red changes many times across.
  const reds = new Set(first.map(([r]) => Math.round(r / 16)));
  expect(reds.size).toBeGreaterThan(6);
  // Another variation, other colors; the same one again, the same.
  await setValues(page, stepId as string, { seed: 7 });
  const second = await row();
  expect(second).not.toEqual(first);
  await setValues(page, stepId as string, { seed: 1 });
  expect(await row()).toEqual(first);
});

test('a gradient overlay runs through many colors, or is noise', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 100, '#808080');
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0, 0, 1, 1),
  });
  // Left to right: red, green in the middle, blue.
  await setValues(page, layerId as string, {
    styleGradient: true,
    styleGradientFrom: '#ff0000',
    styleGradientStops: [{ at: 50, color: '#00ff00' }],
    styleGradientTo: '#0000ff',
    styleGradientAngle: 0,
  });
  const [left, middle, right] = await colorsAt(page, [
    [0.02, 0.5],
    [0.5, 0.5],
    [0.98, 0.5],
  ]);
  expect(left[0]).toBeGreaterThan(230);
  expect(middle[1]).toBeGreaterThan(230);
  expect(right[2]).toBeGreaterThan(230);
  // Noise: red only, changing many times across.
  await setValues(page, layerId as string, {
    styleGradientType: 'noise',
    styleGradientRoughness: 100,
    styleGradientHigh2: 0,
    styleGradientHigh3: 0,
  });
  const row = await colorsAt(
    page,
    Array.from({ length: 40 }, (_, k): [number, number] => [
      0.05 + (k / 40) * 0.9,
      0.5,
    ]),
  );
  expect(row.every(([, g, b]) => g <= 2 && b <= 2)).toBe(true);
  expect(new Set(row.map(([r]) => Math.round(r / 16))).size).toBeGreaterThan(6);
});

test('a gradient stroke runs through many colors', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 100, '#808080');
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffffff',
    placement: box(0.05, 0.3, 0.9, 0.4),
  });
  // A stroke 10 px outside, left to right: red, green in the middle, blue.
  await setValues(page, layerId as string, {
    styleStroke: true,
    styleStrokeWidth: 10,
    styleStrokePosition: 'outside',
    styleStrokeFill: 'gradient',
    styleStrokeGradientFrom: '#ff0000',
    styleStrokeGradientStops: [{ at: 50, color: '#00ff00' }],
    styleStrokeGradientTo: '#0000ff',
    styleStrokeGradientAngle: 0,
  });
  const [left, middle, right] = await colorsAt(page, [
    [0.06, 0.25],
    [0.5, 0.25],
    [0.94, 0.25],
  ]);
  expect(left[0]).toBeGreaterThan(200);
  expect(middle[1]).toBeGreaterThan(230);
  expect(right[2]).toBeGreaterThan(200);
});

test('a shape’s gradient fill as noise, on the canvas and in an SVG', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 256, 64, '#ffffff');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    placement: box(0, 0, 1, 1),
    fillStyle: 'gradient',
    fillAngle: 0,
    fillGradientType: 'noise',
    fillGradientRoughness: 100,
    // Green only.
    fillGradientLow1: 0,
    fillGradientHigh1: 0,
    fillGradientLow2: 30,
    fillGradientHigh2: 100,
    fillGradientLow3: 0,
    fillGradientHigh3: 0,
  });
  const row = Array.from({ length: 16 }, (_, i): [number, number] => [
    (i + 0.5) / 16,
    0.5,
  ]);
  const noisy = await colorsAt(page, row);
  for (const [r, g, b] of noisy) {
    expect(r).toBeLessThanOrEqual(2);
    expect(b).toBeLessThanOrEqual(2);
    expect(g).toBeGreaterThan(70);
  }
  // Rough: it doesn't run evenly from one end to the other.
  expect(new Set(noisy.map(([, g]) => g)).size).toBeGreaterThan(8);

  await setValues(page, stepId as string, { fillGradientSeed: 2 });
  expect(await colorsAt(page, row)).not.toEqual(noisy);

  // An SVG has it as a gradient of its many colors, the shape a vector.
  const svg = (await exported(page, { format: 'svg' })).bytes.toString();
  expect(svg.match(/<stop/g)?.length).toBeGreaterThan(200);
  expect(svg).not.toContain('<image');

  // Back to solid colors: the fill to the gradient end.
  await setValues(page, stepId as string, {
    fill: '#000000',
    fillEnd: '#ffffff',
    fillGradientType: 'solid',
  });
  const [left, right] = await colorsAt(page, [
    [0.02, 0.5],
    [0.98, 0.5],
  ]);
  expect(left[0]).toBeLessThan(20);
  expect(right[0]).toBeGreaterThan(235);
});
