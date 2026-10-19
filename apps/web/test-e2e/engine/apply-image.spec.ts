import { expect, test } from '../fixtures';
import { addLayer, call, colorsAt, near, newCanvas, start } from './agent';

/*
 * Apply Image, as Photoshop does it: a channel of the picture (or of
 * another open photo) blended onto it, Multiply unless said.
 */

test('blends a channel of the picture, or of another photo, onto it', async ({
  page,
}) => {
  await start(page);
  const black = await newCanvas(page, 100, 100, '#000000');
  const photo = await newCanvas(page, 100, 100, '#ff8040');
  const middle: [number, number][] = [[0.5, 0.5]];

  // The blue channel (64) multiplied in: every channel × 64/255.
  const blue = await addLayer(page, 'layer:apply-image', { channel: 'blue' });
  expect(near((await colorsAt(page, middle, photo))[0], [64, 32, 16], 2)).toBe(
    true,
  );
  await call(page, 'remove', { photoId: null, id: blue.stepId });

  // Its gray inverted, in Normal: 255 − (0.3·255 + 0.59·128 + 0.11·64).
  await addLayer(page, 'layer:apply-image', {
    channel: 'gray',
    invert: true,
    blend: 'source-over',
  });
  expect(near((await colorsAt(page, middle, photo))[0], [96, 96, 96], 2)).toBe(
    true,
  );

  // Another photo's RGB, in Normal: its black.
  await addLayer(page, 'layer:apply-image', {
    source: 'photo',
    photos: [black],
    blend: 'source-over',
  });
  expect((await colorsAt(page, middle, photo))[0]).toEqual([0, 0, 0]);
});
