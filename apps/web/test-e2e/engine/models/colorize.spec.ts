import { expect, stubColorizeModel, test } from '../../fixtures';
import {
  addLayer,
  colorsAt,
  newCanvas,
  type Point,
  photoOf,
  setValues,
  start,
} from '../agent';

/*
 * Photoshop's Colorize (docs/local-models.md): the colorize model on the
 * device gives a gray copy's colors, the photo keeping its own lightness;
 * focal points color by hand. The model is a stand-in whose colors are
 * known, kept on the device as a past download left it, so nothing
 * downloads; the exported pixels are checked.
 */

/** Luminance of an sRGB color (0–255 channels), 0–1. */
const luminance = ([r, g, b]: number[]) => {
  const linear = (v: number) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

const LEFT: Point = [0.2, 0.5];
const RIGHT: Point = [0.8, 0.5];

test('colors a gray photo with the model’s colors, keeping its light', async ({
  page,
}) => {
  const { downloads } = await stubColorizeModel(page);
  await start(page);
  await newCanvas(page, 300, 200, '#808080', 'old print');
  const { stepId } = await addLayer(page, 'layer:colorize');
  const [left, right] = await colorsAt(page, [LEFT, RIGHT]);
  expect(left[0]).toBeGreaterThan(left[2] + 40);
  expect(right[2]).toBeGreaterThan(right[0] + 40);
  // The photo's light, as it was.
  const gray = luminance([128, 128, 128]);
  expect(luminance(left)).toBeCloseTo(gray, 1);
  expect(luminance(right)).toBeCloseTo(gray, 1);
  expect((await photoOf(page)).layers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ stepId, toolId: 'layer:colorize' }),
    ]),
  );

  // Saturation −50: gray again.
  await setValues(page, stepId as string, { saturation: -50 });
  const [grayed] = await colorsAt(page, [LEFT]);
  expect(Math.max(...grayed) - Math.min(...grayed)).toBeLessThanOrEqual(2);
  expect(downloads.count).toBe(0);
});

test('colors by hand with a focal point when the model is off', async ({
  page,
}) => {
  const { downloads } = await stubColorizeModel(page);
  await start(page);
  await newCanvas(page, 300, 200, '#808080', 'by hand');
  await addLayer(page, 'layer:colorize', {
    auto: false,
    points: [{ x: 0.2, y: 0.5, color: '#00a000', spread: 30 }],
  });
  const [near, far] = await colorsAt(page, [LEFT, [0.95, 0.5]]);
  expect(near[1]).toBeGreaterThan(near[0] + 30);
  expect(Math.max(...far) - Math.min(...far)).toBeLessThanOrEqual(3);
  expect(downloads.count).toBe(0);
});
