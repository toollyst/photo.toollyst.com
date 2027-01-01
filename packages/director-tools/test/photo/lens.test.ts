import { LCP_50, lcpFile } from '@photo/engine/testing';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const lensStep = (
  window: ReturnType<typeof createMemoryWindow>,
  name = 'beach.jpg',
) =>
  window.committed
    .get(name)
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

  test('leaves what the camera undid alone, unless it is asked to', async () => {
    const window = createMemoryWindow(['straight.jpg']);
    const { call } = await connectAgent(window, 'auto');
    const { data } = await call('copy_to_all_photos', lens('lens_profile'));
    expect(data.photos).toEqual([
      expect.objectContaining({ cameraUndid: ['distortion'] }),
    ]);
    expect(lensStep(window, 'straight.jpg')?.values.profile).toMatchObject({
      done: ['distortion'],
    });
    const again = await call(
      'copy_to_all_photos',
      lens('lens_profile', { lens: { again: true } }),
    );
    expect(JSON.stringify(again.data)).not.toContain('cameraUndid');
    expect(lensStep(window, 'straight.jpg')?.values.profile).not.toHaveProperty(
      'done',
    );
  });

  test('adds a lens from a profile file, and forgets it', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'propose');
    const file = lcpFile([LCP_50]);
    expect(
      (await call('copy_to_all_photos', lens('add_lens', { lens: { file } })))
        .data,
    ).toEqual({ added: 'Canon EF50mm f/1.4 USM' });
    const named = { lens: { name: 'Canon EF50mm f/1.4 USM' } };
    expect(
      (await call('copy_to_all_photos', lens('find_lens', named))).data,
    ).toEqual({ lenses: ['Canon EF50mm f/1.4 USM'] });
    expect(
      (await call('copy_to_all_photos', lens('remove_lens', named))).data,
    ).toEqual({ removed: 'Canon EF50mm f/1.4 USM' });
    for (const [action, more] of [
      ['remove_lens', named],
      ['add_lens', { lens: { file: 'not one' } }],
      ['add_lens', {}],
    ] as const) {
      await expect(
        call('copy_to_all_photos', lens(action, more)),
      ).rejects.toThrow();
    }
    const looking = await connectAgent(createMemoryWindow(), 'ask');
    await expect(
      looking.call('copy_to_all_photos', lens('add_lens', { lens: { file } })),
    ).rejects.toThrow();
  });
});

test('evens a photo by one of white paper, and says why by another it can’t', async () => {
  const window = createMemoryWindow();
  const { call } = await connectAgent(window, 'auto');
  const paper = (more: Record<string, unknown>) =>
    call('copy_to_all_photos', lens('white_paper', more));
  const on = await paper({ lens: { paper: 'paper.jpg', light: 0 } });
  expect(on.data.photos).toMatchObject([
    { photoId: 'beach.jpg', changed: true },
  ]);
  expect(lensStep(window)?.values).toMatchObject({
    flatLight: 0,
    flat: { name: 'paper.jpg' },
  });
  // An agent reads which paper, not its numbers.
  const read = await call('get_photo', {
    photoId: null,
    detail: lensStep(window)?.id ?? null,
  });
  expect(JSON.stringify(read.data)).toContain('"flat":"paper.jpg"');
  const no = await paper({ lens: { paper: 'street.jpg' } });
  expect(no.data.photos).toMatchObject([
    { skipped: 'There is something in that photo.' },
  ]);
  await paper({});
  expect(lensStep(window)?.values.flat).toBeNull();
});
