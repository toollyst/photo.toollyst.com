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
 * Illustrator's and Photoshop's Libraries as an agent uses them
 * (libraries): a swatch saved from one photo stays on the device, after
 * the page is loaded again, and is used in another photo, where it works
 * as the photo's own.
 */

const SWATCHES = {
  photoId: null,
  id: null,
  name: null,
  swatch: null,
  style: null,
  to: null,
};

const LIBRARY = {
  photoId: null,
  ids: null,
  kinds: null,
  layers: null,
  name: null,
  at: null,
};

test('a swatch saved to the library is used in another photo, after a reload', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff', 'First');
  await call(page, 'swatches', {
    ...SWATCHES,
    kind: 'swatch',
    action: 'set',
    name: 'Brand red',
    swatch: { color: '#ff0000', global: true },
  });
  const saved = await call(page, 'libraries', { ...LIBRARY, action: 'save' });
  expect(saved.swatches).toMatchObject([
    { name: 'Brand red', color: '#ff0000' },
  ]);

  // Another visit: the library is still there.
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff', 'Second');
  const listed = await call(page, 'libraries', { ...LIBRARY, action: 'list' });
  expect(listed.swatches).toHaveLength(1);
  const used = await call(page, 'libraries', { ...LIBRARY, action: 'use' });
  const [swatchId] = used.ids as string[];

  const shape = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0, 0, 1, 1),
  });
  await call(page, 'swatches', {
    ...SWATCHES,
    kind: 'swatch',
    action: 'apply',
    id: swatchId,
    to: { layers: [shape.stepId] },
  });
  const [color] = await colorsAt(page, [[0.5, 0.5]]);
  expect(near(color, [255, 0, 0])).toBe(true);

  // Used twice, nothing more comes.
  const again = await call(page, 'libraries', { ...LIBRARY, action: 'use' });
  expect(again.changed).toBe(false);
});
