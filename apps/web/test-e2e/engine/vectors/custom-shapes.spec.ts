import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  start,
} from '../agent';

/*
 * Photoshop's custom shapes as an agent uses them: two shapes kept as one
 * outline (Define Custom Shape), then drawn again bigger, elsewhere, in
 * another color (the Custom Shape tool).
 */

const BLANK = {
  photoId: null,
  id: null,
  name: null,
  swatch: null,
  style: null,
  to: null,
};

const WHITE = [255, 255, 255];
const GREEN = [0, 255, 0];

test('a custom shape is defined from shapes and drawn again', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  // A square and a circle beside it, a gap between: 100 × 40 px together.
  const square = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.05, 0.05, 0.1, 0.1),
  });
  const circle = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff0000',
    placement: box(0.2, 0.05, 0.1, 0.1),
  });
  const kept = await call(page, 'swatches', {
    ...BLANK,
    kind: 'shape',
    action: 'set',
    name: 'Pair',
    to: { layers: [square.stepId, circle.stepId] },
  });
  expect(kept.id).toEqual(expect.any(String));
  // Drawn across most of the picture, green, low down: 300 × 120 px.
  const drawn = await call(page, 'swatches', {
    ...BLANK,
    kind: 'shape',
    action: 'apply',
    name: 'Pair',
    shape: { x: 0.5, y: 0.7, size: 75, fill: '#00ff00' },
  });
  expect(drawn.stepId).toEqual(expect.any(String));
  const [left, gap, right, above] = await colorsAt(page, [
    // The square's middle, the gap, the circle's middle, above it all.
    [0.25, 0.7],
    [0.5, 0.7],
    [0.75, 0.7],
    [0.5, 0.45],
  ]);
  expect(near(left, GREEN, 12), `${left}`).toBe(true);
  expect(near(gap, WHITE, 12), `${gap}`).toBe(true);
  expect(near(right, GREEN, 12), `${right}`).toBe(true);
  expect(near(above, WHITE, 12), `${above}`).toBe(true);
  // The square's corner is filled, the circle's is not.
  const [squareCorner, circleCorner] = await colorsAt(page, [
    [0.14, 0.57],
    [0.86, 0.57],
  ]);
  expect(near(squareCorner, GREEN, 12), `${squareCorner}`).toBe(true);
  expect(near(circleCorner, WHITE, 12), `${circleCorner}`).toBe(true);
});
