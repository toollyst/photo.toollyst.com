import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

describe('timeline', () => {
  test('tracks, keyframes, motions and settings, each an edit', async () => {
    const window = createMemoryWindow(['beach.jpg']);
    window.activeId = 'beach.jpg';
    const { call, attempt } = await connectAgent(window, 'propose');
    const NONE = {
      photoId: null,
      id: null,
      track: null,
      key: null,
      motion: null,
      amount: null,
      settings: null,
    };
    const none = await call('timeline', { ...NONE, action: 'get' });
    expect(none.data).toMatchObject({ tracks: [] });

    const faded = await call('timeline', {
      ...NONE,
      action: 'track',
      id: 'view',
      track: {
        start: null,
        end: null,
        fadeIn: 1,
        fadeOut: null,
        keys: {
          x: null,
          y: null,
          scale: [{ t: 0, value: 100, ease: null }],
          rotation: null,
          opacity: null,
        },
        clear: null,
        remove: null,
      },
    });
    expect(faded.data).toMatchObject({
      tracks: [
        { id: 'view', fadeIn: 1, keys: { scale: [{ t: 0, value: 100 }] } },
      ],
      duration: 5,
      format: 'mp4',
    });

    const keyed = await call('timeline', {
      ...NONE,
      action: 'key',
      id: 'view',
      key: { channel: 'scale', t: 2, value: 150, ease: 'hold' },
    });
    expect(keyed.data.tracks).toEqual([
      {
        id: 'view',
        fadeIn: 1,
        keys: {
          scale: [
            { t: 0, value: 100 },
            { t: 2, value: 150, ease: 'hold' },
          ],
        },
      },
    ]);

    const moving = await call('timeline', {
      ...NONE,
      action: 'motion',
      id: 'view',
      motion: 'zoom-out',
      amount: 50,
    });
    expect(
      (
        moving.data.tracks as { keys: { scale: { value: number }[] } }[]
      )[0].keys.scale.map((key) => key.value),
    ).toEqual([150, 100]);

    const set = await call('timeline', {
      ...NONE,
      action: 'settings',
      settings: {
        duration: 3,
        fps: '24',
        fadeColor: null,
        height: '720',
        format: 'gif',
        quality: null,
      },
    });
    expect(set.data).toMatchObject({
      duration: 3,
      fps: 24,
      height: 720,
      format: 'gif',
    });

    const stranger = await attempt('timeline', {
      ...NONE,
      action: 'track',
      id: 'nobody',
      track: null,
    });
    expect(stranger.text).toContain('is not a layer of this photo');

    const gone = await call('timeline', { ...NONE, action: 'remove' });
    expect(gone.data).toMatchObject({ tracks: [] });
  });
});
