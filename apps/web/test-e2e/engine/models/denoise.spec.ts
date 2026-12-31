import { expect, stubDenoiseModel, test } from '../../fixtures';
import {
  addLayer,
  type Color,
  colorsAt,
  newCanvas,
  type Point,
  photoOf,
  setValues,
  start,
} from '../agent';

/*
 * Reduce noise (docs/local-models.md): the denoise model on the device runs
 * over the picture in overlapping tiles. The model is a stand-in that blurs
 * each tile (`stubDenoiseModel`), kept on the device so nothing downloads;
 * the pixels of the exported file are checked.
 */

/** A 20 × 15 grid of points over the picture, off its edges. */
const GRID: Point[] = Array.from({ length: 300 }, (_, i) => [
  0.03 + (0.94 * (i % 20)) / 19,
  0.03 + (0.94 * Math.floor(i / 20)) / 14,
]);

/** How far the red of these colors spreads around its mean, and the mean. */
function spread(colors: Color[]) {
  const reds = colors.map(([red]) => red);
  const mean = reds.reduce((sum, red) => sum + red, 0) / reds.length;
  const variance =
    reds.reduce((sum, red) => sum + (red - mean) ** 2, 0) / reds.length;
  return { mean, deviation: Math.sqrt(variance) };
}

test('a noisy flat photo comes out flatter, in tiles; at strength 0 it is as it was', async ({
  page,
}) => {
  const { downloads } = await stubDenoiseModel(page);
  await start(page);
  // Larger than one tile each way, so tiles meet and blend.
  await newCanvas(page, 600, 400, '#808080', 'noisy');
  await addLayer(page, 'layer:grain', { amount: 60, size: 1, color: true });
  const noisy = spread(await colorsAt(page, GRID));
  expect(noisy.deviation).toBeGreaterThan(6);

  const { stepId } = await addLayer(page, 'layer:denoise');
  const clean = spread(await colorsAt(page, GRID));
  expect(clean.deviation).toBeLessThan(noisy.deviation / 2);
  expect(Math.abs(clean.mean - noisy.mean)).toBeLessThan(4);
  expect((await photoOf(page)).layers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ stepId, toolId: 'layer:denoise' }),
    ]),
  );

  await setValues(page, stepId as string, { strength: 0 });
  const untouched = await colorsAt(page, GRID);
  expect(spread(untouched)).toEqual(noisy);
  expect(downloads.count).toBe(0);
});
