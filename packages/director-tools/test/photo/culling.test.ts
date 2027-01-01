import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const face = (open: number, blur: number) => ({
  box: { x: 0.3, y: 0.2, width: 0.25, height: 0.3 },
  open,
  blur,
});

describe('cull', () => {
  test('says which photos to keep and which to set aside, and why', async () => {
    const window = createMemoryWindow();
    window.culling_ = {
      good: { faces: [face(0.3, 0.9)], blur: 1 },
      blink: { faces: [face(0.04, 1)], blur: 1 },
      soft: { faces: [], blur: 3.6 },
    };
    const { call } = await connectAgent(window, 'ask');
    const all = await call('cull', { workIds: null, eyes: null, focus: null });
    expect(all.data).toEqual({
      keep: ['good'],
      reject: [
        { workId: 'blink', reasons: ['eyes-closed'], faces: 1, blur: 1 },
        { workId: 'soft', reasons: ['out-of-focus'], faces: 0, blur: 3.6 },
      ],
    });

    // Focus only: the face model isn't asked, so blinks are kept.
    const focus = await call('cull', {
      workIds: ['blink', 'soft', 'gone'],
      eyes: false,
      focus: null,
    });
    expect(focus.data).toEqual({
      keep: ['blink'],
      reject: [
        { workId: 'soft', reasons: ['out-of-focus'], faces: 0, blur: 3.6 },
      ],
      failed: ['gone'],
    });
  });
});

test('photos kept twice are told, and many are named by a rule', async () => {
  const window = createMemoryWindow();
  window.duplicates_ = [['whole', 'small']];
  const { call } = await connectAgent(window, 'propose');
  expect(
    (
      await call('cull', {
        workIds: null,
        eyes: null,
        focus: null,
        copies: true,
      })
    ).data,
  ).toEqual({
    copies: [['whole', 'small']],
    read: 2,
  });
  expect(
    (
      await call('rename_photos', {
        ids: ['a', 'b'],
        template: 'Jeju-{n:3}',
        start: 9,
      })
    ).data,
  ).toEqual({
    renamed: [
      { id: 'a', name: 'a.jpg', next: 'Jeju-009.jpg' },
      { id: 'b', name: 'b.jpg', next: 'Jeju-010.jpg' },
    ],
  });
});
