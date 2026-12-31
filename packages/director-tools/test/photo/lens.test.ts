import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const lensStep = (window: ReturnType<typeof createMemoryWindow>) =>
  window.committed
    .get('beach.jpg')
    ?.steps.find(
      (step) => step.toolId === 'layer:lens-correction' && !step.groupId,
    );

const lens = (action: string, more: Record<string, unknown> = {}) => ({
  photoId: null,
  to: null,
  only: null,
  action,
  ...more,
});

describe('lens profile', () => {
  test('finds the photo’s lens, puts its profile on, and takes it off', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    expect(
      (
        await call(
          'copy_to_all_photos',
          lens('find_lens', { lens: { name: '24mm' } }),
        )
      ).data,
    ).toEqual({ lenses: ['Test 24mm f/2.8'] });
    const { data } = await call(
      'copy_to_all_photos',
      lens('lens_profile', { lens: { vignetting: 50 } }),
    );
    expect(data.photos).toEqual([
      expect.objectContaining({
        photoId: 'beach.jpg',
        lens: 'Test 24mm f/2.8',
        camera: 'Test Camera',
      }),
    ]);
    expect(lensStep(window)?.values).toMatchObject({
      profileVignetting: 50,
      profile: { name: 'Test 24mm f/2.8' },
    });
    // An agent reads the lens, not its numbers.
    const read = await call('get_photo', {
      photoId: null,
      detail: lensStep(window)?.id ?? null,
    });
    expect(JSON.stringify(read.data)).toContain('"profile":"Test 24mm f/2.8"');
    await call('copy_to_all_photos', lens('lens_off'));
    expect(lensStep(window)?.values.profile).toMatchObject({
      name: 'Test 24mm f/2.8',
      off: true,
    });
    const off = await call('get_photo', {
      photoId: null,
      detail: lensStep(window)?.id ?? null,
    });
    expect(JSON.stringify(off.data)).toContain(
      '"profile":"Test 24mm f/2.8 (off)"',
    );
  });

  test('says when there is no profile for a lens', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const { data } = await call(
      'copy_to_all_photos',
      lens('lens_profile', { lens: { name: 'Nope 50mm' } }),
    );
    expect(data.photos).toEqual([
      {
        photoId: 'beach.jpg',
        skipped: 'There is no profile for this lens yet.',
      },
    ]);
    expect(lensStep(window)).toBeUndefined();
  });
});
