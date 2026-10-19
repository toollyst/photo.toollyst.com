import { expect, test } from '../fixtures';
import { addLayer, box, call, near, newCanvas, start } from './agent';

/*
 * The color sampler and the histogram (Photoshop's Info and Histogram
 * panels): numbers read from the picture at its own size, a square of
 * pixels averaged, and what is below a layer.
 */

type Sample = {
  px: number[];
  hex: string;
  rgb: [number, number, number];
  lab: number[];
};
type Sampled = { samples: Sample[]; size: unknown; histogram: unknown };

const NONE = {
  photoId: null,
  points: null,
  size: null,
  region: null,
  upTo: null,
};

test('samples colors at full size, averages a square, and reads the histogram', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 300, 200, '#ffffff');
  const red = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.5, 1),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0, 0, 0.5, 1),
  });

  const { samples, size } = (await call(page, 'sample', {
    ...NONE,
    points: [
      { x: 0.75, y: 0.5 },
      // The red's right edge, at pixel 150: one red column in three.
      { x: 150.5 / 300, y: 0.05 },
    ],
    size: 3,
  })) as Sampled;
  expect(size).toEqual({ width: 300, height: 200 });
  expect(samples[0]).toMatchObject({
    px: [225, 100],
    hex: '#ffffff',
    lab: [100, 0, 0],
  });
  expect(samples[1].px).toEqual([150, 10]);
  expect(near(samples[1].rgb, [255, 170, 170], 4)).toBe(true);

  // Below the ellipse on top, the red shows at its middle.
  const below = (await call(page, 'sample', {
    ...NONE,
    points: [{ x: 0.25, y: 0.5 }],
    upTo: red.stepId,
  })) as Sampled;
  expect(below.samples[0]).toMatchObject({ hex: '#ff0000', lab: [54, 81, 70] });

  const { histogram } = await call(page, 'sample', {
    ...NONE,
    region: { x: 0.5, y: 0, width: 0.5, height: 1 },
  });
  expect(histogram).toMatchObject({
    pixels: 150 * 200,
    luminosity: { mean: 255, median: 255, stdDev: 0 },
    clipped: { shadows: 0, highlights: 100 },
  });
});
