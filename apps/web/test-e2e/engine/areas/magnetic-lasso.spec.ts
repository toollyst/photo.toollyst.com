import { expect, stubPaper, test } from '../../fixtures';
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
 * Photoshop's Magnetic Lasso as an agent uses it: points clicked loosely
 * round a dark square, the selection running along its edges, not along
 * the lines between the points.
 */

const WHITE = [255, 255, 255];
const GREEN = [0, 255, 0];

test('a magnetic selection keeps to the edges of what it goes round', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#202020',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  // Points 20 pixels off each corner, outside it.
  const selected = await call(page, 'select_area', {
    photoId: null,
    kind: 'magnetic',
    how: 'replace',
    xy: [0.2, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8],
    tolerance: 8,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });
  expect(JSON.stringify(selected)).toContain('lasso');
  await call(page, 'selection', {
    photoId: null,
    action: 'fill',
    ids: null,
    amount: null,
    color: '#00ff00',
    refine: null,
  });
  const [between, edge, middle] = await colorsAt(page, [
    // Inside the points' lines, outside the square: left out.
    [0.22, 0.5],
    [0.27, 0.5],
    [0.5, 0.5],
  ]);
  expect(near(between, WHITE), `${between}`).toBe(true);
  expect(near(edge, GREEN), `${edge}`).toBe(true);
  expect(near(middle, GREEN), `${middle}`).toBe(true);
});
