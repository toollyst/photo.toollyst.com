import { expect, test } from '../fixtures';
import { addLayer, newCanvas, output, type Point, start } from './agent';

/*
 * What the GPU engine's 32 bits keep that 8 bits lose
 * (docs/high-bit-pipeline.md §4): a smooth ramp pushed hard stays smooth
 * (G1), and light pushed past white comes back when brought down again
 * (G2). The 8-bit engine fails both, so they are marked as failing until
 * the GPU engine replaces it; then the marks come off.
 */

const WIDTH = 1024;
/** One point per pixel along the middle row. */
const ROW: Point[] = Array.from({ length: WIDTH }, (_, x) => [
  (x + 0.5) / WIDTH,
  0.5,
]);

/** A canvas with a left-to-right ramp between two grays. */
async function ramp(
  page: Parameters<typeof start>[0],
  from: string,
  to: string,
) {
  await start(page);
  await newCanvas(page, WIDTH, 64, '#000000');
  await addLayer(page, 'layer:gradient', {
    from,
    to,
    reach: 100,
    mix: 'source-over',
  });
}

const greens = async (page: Parameters<typeof start>[0]) =>
  (await output(page, ROW)).pixels.map((pixel) => pixel[1]);

test('a dark ramp pushed three stops brighter stays smooth (G1)', async ({
  page,
}) => {
  test.fail(true, 'The 8-bit engine bands; the GPU engine must not.');
  await ramp(page, '#000000', '#1c1c1c');
  await addLayer(page, 'layer:exposure', { exposure: 3 });
  const row = await greens(page);
  // It is a ramp still: from black to well above it.
  expect(row[0]).toBeLessThan(8);
  expect(row[WIDTH - 1]).toBeGreaterThan(60);
  // No step between neighbours wider than two levels: 8 bits make ~8.
  let widest = 0;
  for (let x = 1; x < WIDTH; x++) {
    widest = Math.max(widest, Math.abs(row[x] - row[x - 1]));
  }
  expect(widest).toBeLessThanOrEqual(2);
});

test('light pushed past white comes back when brought down (G2)', async ({
  page,
}) => {
  test.fail(
    true,
    'The 8-bit engine clips between layers; the GPU engine must not.',
  );
  await ramp(page, '#606060', '#ffffff');
  const before = await greens(page);
  await addLayer(page, 'layer:exposure', { exposure: 2 });
  await addLayer(page, 'layer:exposure', { exposure: -2 });
  const after = await greens(page);
  let worst = 0;
  for (let x = 0; x < WIDTH; x++) {
    worst = Math.max(worst, Math.abs(after[x] - before[x]));
  }
  // Within a level or two of where it was: 8 bits leave the light half gray.
  expect(worst).toBeLessThanOrEqual(2);
});
