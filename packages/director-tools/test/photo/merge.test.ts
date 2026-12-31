import { DEFAULT_COLLAGE, DEFAULT_MERGE } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('several photos made into a new one', () => {
  test('merges them as asked, the rest of the settings as they are by default', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg', 'c.jpg']);
    const { call } = await connectAgent(window, 'propose');
    const { data } = await call('merge_photos', {
      photoIds: ['a.jpg', 'b.jpg', 'c.jpg'],
      kind: 'hdr',
      reference: 'b.jpg',
      settings: { ghosts: 'high' },
    });
    expect(data).toMatchObject({
      photoId: 'merged',
      kind: 'hdr',
      reference: 'b.jpg',
      leftOut: [],
    });
    expect(window.mergesWith).toEqual([
      {
        photoIds: ['a.jpg', 'b.jpg', 'c.jpg'],
        kind: 'hdr',
        reference: 'b.jpg',
        settings: { ...DEFAULT_MERGE, ghosts: 'high' },
      },
    ]);
    await call('merge_photos', {
      photoIds: ['a.jpg', 'b.jpg'],
      kind: null,
      reference: null,
      settings: null,
    });
    expect(window.mergesWith[1]).toMatchObject({ kind: null, reference: null });
  });

  test('lays them out as a collage', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const { call } = await connectAgent(window, 'propose');
    const { data } = await call('collage_photos', {
      photoIds: ['a.jpg', 'b.jpg'],
      settings: { layout: 'row-2', gap: 0 },
    });
    expect(data).toMatchObject({ photos: [{ photoId: 'collage' }] });
    expect(window.collagesWith[0].settings).toEqual({
      ...DEFAULT_COLLAGE,
      layout: 'row-2',
      gap: 0,
    });
  });

  test('is not for one photo, nor for an agent that only looks', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.jpg']);
    const ask = { kind: null, reference: null, settings: null };
    const proposing = await connectAgent(window, 'propose');
    const one = await proposing.attempt('merge_photos', {
      photoIds: ['a.jpg'],
      ...ask,
    });
    expect(one.result.isError).toBe(true);
    const looking = await connectAgent(window, 'ask');
    const refused = await looking.attempt('merge_photos', {
      photoIds: ['a.jpg', 'b.jpg'],
      ...ask,
    });
    expect(refused.result.isError).toBe(true);
    expect(window.mergesWith).toEqual([]);
  });
});
