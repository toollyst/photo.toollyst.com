import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Illustrator's graphic styles: a look kept by name, put on other things,
 * which follow it when it is redefined.
 */

const BLANK = {
  photoId: null,
  id: null,
  name: null,
  swatch: null,
  style: null,
  to: null,
};

test('a kept look drawn on another shape, and redrawn when redefined', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const left = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.05, 0.1, 0.4, 0.8),
  });
  const right = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.55, 0.1, 0.4, 0.8),
  });
  const kept = await call(page, 'swatches', {
    ...BLANK,
    kind: 'graphic',
    action: 'set',
    name: 'Alert',
    to: { layers: [left.stepId] },
  });
  await call(page, 'swatches', {
    ...BLANK,
    kind: 'graphic',
    action: 'apply',
    id: kept.id,
    to: { layers: [right.stepId] },
  });
  const [ellipse] = await colorsAt(page, [[0.75, 0.5]]);
  expect(near(ellipse, [255, 0, 0], 4), `${ellipse}`).toBe(true);

  // The first turns green; the style is redefined from it.
  await setValues(page, left.stepId as string, { fill: '#00ff00' });
  await call(page, 'swatches', {
    ...BLANK,
    kind: 'graphic',
    action: 'set',
    id: kept.id,
    to: { layers: [left.stepId] },
  });
  const [square, followed] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(square, [0, 255, 0], 4), `${square}`).toBe(true);
  expect(near(followed, [0, 255, 0], 4), `${followed}`).toBe(true);
});
