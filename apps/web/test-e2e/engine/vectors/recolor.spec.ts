import { expect, test } from '../../fixtures';
import { addLayer, box, call, colorsAt, newCanvas, start } from '../agent';

/* Illustrator's Recolor Artwork: a color mapped to another, or every hue turned. */

const NONE = {
  photoId: null,
  ids: null,
  map: null,
  tolerance: null,
  hue: null,
  saturation: null,
  lightness: null,
};

test('recolors layers by a map, then by turning every hue', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 100, 100, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 1, 1),
  });
  const mapped = await call(page, 'recolor', {
    ...NONE,
    map: [{ from: '#ff0000', to: '#00ff00' }],
  });
  expect(mapped.stepIds).toHaveLength(1);
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([0, 255, 0]);
  await call(page, 'recolor', { ...NONE, hue: 120 });
  expect((await colorsAt(page, [[0.5, 0.5]]))[0]).toEqual([0, 0, 255]);
});
