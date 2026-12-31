import { expect, test } from '../../fixtures';
import { addLayer, box, colorsAt, near, newCanvas, start } from '../agent';

/*
 * A shape's live corners and pie (Photoshop's Properties, Illustrator's
 * Live Shapes) as an agent sets them: corners cut straight, one corner
 * rounded alone, an ellipse drawn as a quarter pie.
 */

const WHITE = [255, 255, 255];
const RED = [255, 0, 0];

test('corners cut and rounded each their own way, and a pie', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  // Corners cut straight across, 36 px along each side.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.3, 0.3),
    radius: 30,
    cornerType: 'chamfer',
  });
  // Only the top left corner rounded, as far as it goes.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.6, 0.1, 0.3, 0.3),
    corners: 'each',
    radiusTopLeft: 50,
  });
  // A quarter of a circle, from 3 o'clock up to 12.
  await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff0000',
    placement: box(0.1, 0.6, 0.3, 0.3),
    pieStart: 0,
    pieEnd: 90,
  });
  const [cut, cutMiddle, rounded, square, pie, notPie] = await colorsAt(page, [
    [0.11, 0.11],
    [0.25, 0.25],
    [0.62, 0.12],
    [0.89, 0.11],
    [0.3, 0.7],
    [0.2, 0.8],
  ]);
  expect(near(cut, WHITE, 12), `${cut}`).toBe(true);
  expect(near(cutMiddle, RED, 12), `${cutMiddle}`).toBe(true);
  expect(near(rounded, WHITE, 12), `${rounded}`).toBe(true);
  expect(near(square, RED, 12), `${square}`).toBe(true);
  expect(near(pie, RED, 12), `${pie}`).toBe(true);
  expect(near(notPie, WHITE, 12), `${notPie}`).toBe(true);
});
