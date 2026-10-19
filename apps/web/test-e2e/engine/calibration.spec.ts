import { expect, test } from '../fixtures';
import { addLayer, box, colorsAt, newCanvas, start } from './agent';

/*
 * Lightroom's camera calibration: the primaries move, white stays white,
 * and the shadows take a tint.
 */

test('turns the red primary and tints the shadows, white staying white', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  // Red on the left, dark gray on the right, white between.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#c81e1e',
    placement: box(0, 0, 0.3, 1),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#282828',
    placement: box(0.7, 0, 0.3, 1),
  });
  await addLayer(page, 'layer:calibration', {
    redHue: 100,
    shadowsTint: 100,
  });
  const [red, white, dark] = await colorsAt(page, [
    [0.15, 0.5],
    [0.5, 0.5],
    [0.85, 0.5],
  ]);
  // Toward orange: more green than the 30 it had.
  expect(red[1]).toBeGreaterThan(40);
  expect(white).toEqual([255, 255, 255]);
  // Magenta: less green than red and blue.
  expect(dark[1]).toBeLessThan(dark[0]);
  expect(dark[1]).toBeLessThan(dark[2]);
});
