import { expect, stubDenoiseModel, test } from '../../fixtures';
import {
  addLayer,
  type Color,
  colorsAt,
  openImage,
  type Point,
  photoOf,
  setValues,
  start,
} from '../agent';
import { noisyPhoto } from './noise';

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

/** How far the blue of these colors spreads around its mean, and the mean. */
function spread(colors: Color[]) {
  const blues = colors.map(([, , blue]) => blue);
  const mean = blues.reduce((sum, blue) => sum + blue, 0) / blues.length;
  const variance =
    blues.reduce((sum, blue) => sum + (blue - mean) ** 2, 0) / blues.length;
  return { mean, deviation: Math.sqrt(variance) };
}

test('a noisy flat photo comes out flatter, in tiles; at strength 0 it is as it was', async ({
  page,
}) => {
  const { downloads } = await stubDenoiseModel(page);
  await start(page);
  // Larger than one tile each way, so tiles meet and blend.
  await openImage(page, noisyPhoto(600, 400));
  const noisy = spread(await colorsAt(page, GRID));
  expect(noisy.deviation).toBeGreaterThan(50);

  const { stepId } = await addLayer(page, 'layer:denoise');
  const clean = spread(await colorsAt(page, GRID));
  expect(clean.deviation).toBeLessThan(noisy.deviation / 10);
  expect(Math.abs(clean.mean - noisy.mean)).toBeLessThan(4);
  expect((await photoOf(page)).canvas).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ stepId, toolId: 'layer:denoise' }),
    ]),
  );

  await setValues(page, stepId as string, { strength: 0 });
  const untouched = await colorsAt(page, GRID);
  expect(spread(untouched)).toEqual(noisy);
  expect(downloads.count).toBe(0);
});
