import { describe, expect, it } from 'vitest';

import {
  cleanTrack,
  frameCount,
  keyValue,
  normalizeTracks,
  trackAt,
  viewAt,
} from '../../src/core/timeline';

describe('normalizeTracks', () => {
  it('keeps one track a layer, keys in time order and in range', () => {
    const [track] = normalizeTracks([
      { id: 'a', start: 1 },
      {
        id: 'a',
        start: 2,
        end: 1,
        fadeIn: -1,
        keys: {
          opacity: [
            { t: 3, value: 500 },
            { t: 1, value: 20, ease: 'hold' },
            { t: 3, value: 40 },
            { t: 'x', value: 1 },
          ],
          wobble: [{ t: 0, value: 1 }],
        },
      },
    ]);
    expect(track).toEqual({
      id: 'a',
      start: 2,
      keys: {
        opacity: [
          { t: 1, value: 20, ease: 'hold' },
          { t: 3, value: 40 },
        ],
      },
    });
  });

  it('drops what has no id', () => {
    expect(normalizeTracks([{ start: 1 }, null, 'a'])).toEqual([]);
  });
});

describe('keyValue', () => {
  const keys = [
    { t: 1, value: 0 },
    { t: 3, value: 100 },
  ];

  it('holds the ends and goes straight between', () => {
    expect(keyValue(keys, 'x', 0)).toBe(0);
    expect(keyValue(keys, 'x', 2)).toBe(50);
    expect(keyValue(keys, 'x', 9)).toBe(100);
  });

  it('eases or holds by the earlier key', () => {
    const smooth = [{ ...keys[0], ease: 'smooth' as const }, keys[1]];
    expect(keyValue(smooth, 'x', 1.5)).toBeCloseTo(15.625);
    const held = [{ ...keys[0], ease: 'hold' as const }, keys[1]];
    expect(keyValue(held, 'x', 2.9)).toBe(0);
  });

  it('rests with no keys', () => {
    expect(keyValue(undefined, 'scale', 1)).toBe(100);
    expect(keyValue([], 'opacity', 1)).toBe(100);
  });
});

describe('trackAt', () => {
  it('shows a clip from its start to its end, fading in and out', () => {
    const track = { id: 'a', start: 1, end: 3, fadeIn: 1, fadeOut: 0.5 };
    expect(trackAt(track, 0.5, 5).shown).toBe(false);
    expect(trackAt(track, 1.5, 5)).toMatchObject({ shown: true, fade: 0.5 });
    expect(trackAt(track, 2.75, 5).fade).toBeCloseTo(0.5);
    expect(trackAt(track, 3, 5)).toMatchObject({ shown: false, fade: 0 });
  });

  it('ends with the timeline', () => {
    expect(trackAt({ id: 'a', start: 1 }, 4.9, 5).shown).toBe(true);
    expect(trackAt({ id: 'a', end: 9 }, 5, 5).shown).toBe(false);
  });

  it('gives an opacity only when it has keys for it', () => {
    expect(trackAt({ id: 'a' }, 1, 5).opacity).toBeNull();
    const keyed = { id: 'a', keys: { opacity: [{ t: 0, value: 40 }] } };
    expect(trackAt(keyed, 1, 5).opacity).toBe(40);
  });
});

describe('viewAt', () => {
  it('shows the whole picture with no view track', () => {
    expect(viewAt(undefined, 1, 5)).toEqual({
      x: 0,
      y: 0,
      scale: 100,
      rotation: 0,
      cover: 0,
    });
  });

  it('fades from and to its color over the whole timeline', () => {
    const view = { id: 'view', start: 2, fadeIn: 1, fadeOut: 1 };
    expect(viewAt(view, 0, 4).cover).toBe(1);
    expect(viewAt(view, 0.5, 4).cover).toBeCloseTo(0.5);
    expect(viewAt(view, 2, 4).cover).toBe(0);
    expect(viewAt(view, 3.75, 4).cover).toBeCloseTo(0.75);
  });

  it('zooms by its keys', () => {
    const view = {
      id: 'view',
      keys: {
        scale: [
          { t: 0, value: 100 },
          { t: 4, value: 200 },
        ],
      },
    };
    expect(viewAt(view, 2, 4).scale).toBe(150);
  });
});

it('counts frames', () => {
  expect(frameCount(2, 30)).toBe(60);
  expect(frameCount(0.01, 30)).toBe(1);
});

describe('a track’s fade colors', () => {
  it('keeps hex colors, lower case, and drops anything else', () => {
    expect(
      cleanTrack({ id: 'a', fadeInColor: '#FFAA00', fadeOutColor: 'black' }),
    ).toEqual({ id: 'a', fadeInColor: '#ffaa00' });
  });

  it('says which fade a moment is in', () => {
    const track = { id: 'a', start: 1, end: 5, fadeIn: 1, fadeOut: 2 };
    expect(trackAt(track, 1.5, 10)).toMatchObject({ fade: 0.5, fading: 'in' });
    expect(trackAt(track, 3, 10)).toMatchObject({ fade: 1, fading: null });
    expect(trackAt(track, 4.5, 10)).toMatchObject({
      fade: 0.25,
      fading: 'out',
    });
  });
});
