import { eyesOf } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('red_eye', () => {
  test('fixes the eyes pointed at on one layer, and says which had none', async () => {
    const window = createMemoryWindow();
    const { call, attempt } = await connectAgent(window);
    const [width, height] = [1600, 1200];
    window.redEyes.set('beach.jpg', [
      { x: width * 0.4, y: height * 0.4, r: 12 },
      { x: width * 0.5, y: height * 0.4, r: 12 },
    ]);
    const { data } = await call('red_eye', {
      photoId: null,
      eyes: 'person',
      at: [
        [0.4, 0.4],
        [0.5, 0.4],
        [0.8, 0.8],
      ],
      set: { darken: 80 },
    });
    expect(data).toMatchObject({ fixed: 2, eyes: 2 });
    expect(data.note).toContain('no red');
    const steps =
      (window.drafts.get('beach.jpg') ?? window.committed.get('beach.jpg'))
        ?.steps ?? [];
    const step = steps.find(({ id }) => id === data.stepId);
    expect(step?.values.darken).toBe(80);
    expect(step && eyesOf(step)).toHaveLength(2);
    expect(
      (await attempt('red_eye', { photoId: null, at: [[0.8, 0.8]] })).text,
    ).toContain('No pupil');
    expect((await attempt('red_eye', { photoId: null })).text).toContain(
      'No face',
    );
    expect(
      (await attempt('red_eye', { photoId: null, eyes: 'pet' })).text,
    ).toContain('Point at');
  });
});
