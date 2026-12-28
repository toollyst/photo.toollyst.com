import { callTool, expect, test } from '../fixtures';
import { addLayer, decode, near, newCanvas, start } from './agent';

/*
 * A photo before and after its edits in one picture (docs/build/items/
 * S-46.md), for an agent: as it was opened, on the canvas as it is now.
 */

test('a photo as it was and as it is beside each other, a line of the paper between', async ({
  page,
}) => {
  await start(page);
  const photo = await newCanvas(page, 200, 100, '#c83232', 'One');
  await addLayer(page, 'layer:adjust', { saturation: -100 }, null, photo);
  const made = await callTool(
    page,
    'before_after',
    {
      photoIds: [photo],
      settings: {
        labels: null,
        gap: 10,
        background: '#00ff00',
        format: 'png',
      },
      save: null,
    },
    'ask',
  );
  expect(made.isError, made.text).toBeFalsy();
  expect(JSON.parse(made.text)).toMatchObject({
    name: 'One-before-after.png',
    mimeType: 'image/png',
    photos: 1,
  });
  const [file] = made.content as unknown as { resource: { blob: string } }[];
  const { width, height, pixels } = await decode(
    page,
    { base64: file.resource.blob, mimeType: 'image/png' },
    [
      [0.2, 0.5],
      [0.5, 0.5],
      [0.8, 0.5],
    ],
  );
  expect([width, height]).toEqual([410, 100]);
  const [before, between, after] = pixels;
  expect(near(before, [200, 50, 50])).toBe(true);
  expect(near(between, [0, 255, 0])).toBe(true);
  expect(
    Math.max(...after.slice(0, 3)) - Math.min(...after.slice(0, 3)),
  ).toBeLessThan(4);
});
