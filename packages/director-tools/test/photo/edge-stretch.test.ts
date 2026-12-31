import type { JsonObject } from '@photo/director-mcp';
import { expect, test } from 'vitest';

import { createMemoryWindow, faceAt } from '../../testing';
import { connectAgent } from '../connect';

/** What a wide lens stretched, taken back by the faces of the photo: the test window's is of 16 mm. */
const fitted = async (faces: number[][], props?: JsonObject) => {
  const window = createMemoryWindow();
  window.faces.set('beach.jpg', faces);
  const { call } = await connectAgent(window, 'auto');
  if (props) {
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:lens-correction',
      values: props,
      layerId: null,
    });
  }
  const { data } = await call('straighten', { photoId: null, by: 'faces' });
  const lens = window.committed.get('beach.jpg')?.steps;
  return { data, lens: lens?.map(({ values }) => values) ?? [] };
};

test('"faces" writes one slider of the photo’s own lens', async () => {
  const { data, lens } = await fitted([faceAt(0.9, 0.5, 0.1)]);
  expect(lens).toHaveLength(1);
  expect(Number(lens[0].projection)).toBeGreaterThan(40);
  expect(data).toMatchObject({ projection: lens[0].projection });
  expect(data.note).toBeUndefined();
});

test('a face in a corner is told of, with the way that takes it back', async () => {
  const corner = [faceAt(0.94, 0.08, 0.08)];
  expect((await fitted(corner)).data.note).toMatch(/projectionKeeps/);
  const round = await fitted(corner, { projectionKeeps: 'faces' });
  expect(round.data.note).toBeUndefined();
  expect(round.lens[0]).toMatchObject({ projectionKeeps: 'faces' });
});

test('nothing changes where no face says so', async () => {
  const none = await fitted([]);
  expect(none.lens).toHaveLength(0);
  expect(JSON.stringify(none.data)).toMatch(/no face was found/);
  expect((await fitted([faceAt(0.5, 0.5, 0.1)])).lens).toHaveLength(0);
});
