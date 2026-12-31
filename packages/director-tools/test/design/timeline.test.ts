import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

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
      transition: null,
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
        fadeInColor: null,
        fadeOutColor: null,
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

  test('a video clip’s speed: its track grows to play it whole', async () => {
    const window = createMemoryWindow(['beach.jpg']);
    window.activeId = 'beach.jpg';
    const { call, attempt } = await connectAgent(window, 'propose');
    const NONE = {
      photoId: null,
      id: null,
      track: null,
      key: null,
      motion: null,
      transition: null,
      amount: null,
      settings: null,
    };
    const added = await call('add_layer', {
      photoId: null,
      layerId: null,
      name: null,
      toolId: 'layer:video',
      values: { length: 4 },
    });
    const id = added.data.stepId as string;
    await call('timeline', {
      ...NONE,
      action: 'track',
      id,
      track: {
        start: null,
        end: 4,
        fadeIn: null,
        fadeOut: null,
        fadeInColor: null,
        fadeOutColor: null,
        keys: null,
        clear: null,
        remove: null,
      },
    });
    const fast = await call('timeline', {
      ...NONE,
      action: 'speed',
      id,
      amount: 200,
    });
    expect(fast.data.tracks).toEqual([{ id, end: 2 }]);
    const shape = await attempt('timeline', {
      ...NONE,
      action: 'speed',
      id: 'nobody',
      amount: 50,
    });
    expect(shape.text).toContain('is not a video layer');
  });

  test('transitions: a fade with black, a cross fade with the next clip', async () => {
    const window = createMemoryWindow(['beach.jpg']);
    window.activeId = 'beach.jpg';
    const { call, attempt } = await connectAgent(window, 'propose');
    const NONE = {
      photoId: null,
      id: null,
      track: null,
      key: null,
      motion: null,
      transition: null,
      amount: null,
      settings: null,
    };
    const TRACK = {
      start: null,
      end: null,
      fadeIn: null,
      fadeOut: null,
      fadeInColor: null,
      fadeOutColor: null,
      keys: null,
      clear: null,
      remove: null,
    };
    const ids: string[] = [];
    for (const fill of ['#ff0000', '#0000ff']) {
      const added = await call('add_layer', {
        photoId: null,
        layerId: null,
        name: null,
        toolId: 'layer:shape',
        values: { fill },
      });
      ids.push(added.data.stepId as string);
    }
    await call('timeline', {
      ...NONE,
      action: 'track',
      id: ids[0],
      track: { ...TRACK, end: 2 },
    });
    await call('timeline', {
      ...NONE,
      action: 'track',
      id: ids[1],
      track: { ...TRACK, start: 2, end: 4 },
    });
    const black = await call('timeline', {
      ...NONE,
      action: 'transition',
      id: ids[1],
      transition: { kind: 'fade-black', at: 'end', seconds: 1, color: null },
    });
    expect(black.data.tracks[1]).toMatchObject({
      fadeOut: 1,
      fadeOutColor: '#000000',
    });
    const crossed = await call('timeline', {
      ...NONE,
      action: 'transition',
      id: ids[1],
      transition: { kind: 'cross-fade', at: 'start', seconds: 1, color: null },
    });
    expect(crossed.data.tracks).toEqual([
      { id: ids[0], end: 2.5 },
      {
        id: ids[1],
        start: 1.5,
        end: 4,
        fadeIn: 1,
        fadeOut: 1,
        fadeOutColor: '#000000',
      },
    ]);
    const lonely = await attempt('timeline', {
      ...NONE,
      action: 'transition',
      id: ids[0],
      transition: { kind: 'cross-fade', at: 'start', seconds: 1, color: null },
    });
    expect(lonely.text).toContain('No clip next to');
  });
});
