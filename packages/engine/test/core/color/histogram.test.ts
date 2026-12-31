import { describe, expect, it } from 'vitest';

import { clippedPicture, countLevels } from '../../../src/core/color/histogram';

const pixels = (...all: [number, number, number, number?][]) =>
  Uint8ClampedArray.from(
    all.flatMap(([r, g, b, alpha = 255]) => [r, g, b, alpha]),
  );
const filled = (bins: Uint32Array) =>
  [...bins].flatMap((count, level) => (count ? [[level, count]] : []));

describe('countLevels', () => {
  it('counts each channel and Photoshop’s luminosity by level', () => {
    const counts = countLevels(pixels([10, 20, 30], [10, 200, 30], [1, 2, 3]));
    expect(filled(counts.red)).toEqual([
      [1, 1],
      [10, 2],
    ]);
    expect(filled(counts.green)).toEqual([
      [2, 1],
      [20, 1],
      [200, 1],
    ]);
    expect(filled(counts.blue)).toEqual([
      [3, 1],
      [30, 2],
    ]);
    // 0.3 red + 0.59 green + 0.11 blue, rounded.
    expect(filled(counts.luma)).toEqual([
      [2, 1],
      [18, 1],
      [124, 1],
    ]);
    expect(counts).toMatchObject({ shown: 3, read: 3 });
  });

  it('counts a pixel as clipped when any one channel is at its end', () => {
    const counts = countLevels(
      pixels([0, 9, 9], [0, 0, 0], [9, 255, 9], [0, 255, 9], [1, 254, 9]),
    );
    expect(counts).toMatchObject({ shadows: 3, highlights: 2, shown: 5 });
  });

  it('leaves out what hardly shows: alpha under half', () => {
    const counts = countLevels(
      pixels([0, 0, 0, 0], [255, 255, 255, 127], [7, 7, 7, 128]),
    );
    expect(counts).toMatchObject({
      shown: 1,
      read: 3,
      shadows: 0,
      highlights: 0,
    });
    expect(filled(counts.luma)).toEqual([[7, 1]]);
  });
});

describe('clippedPicture', () => {
  const seen = pixels(
    [0, 90, 90],
    [90, 255, 90],
    [0, 255, 90],
    [90, 90, 90],
    [255, 255, 255, 60],
  );
  const drawn = (view: Parameters<typeof clippedPicture>[1]) => {
    const data = clippedPicture(seen, view);
    return Array.from({ length: data.length / 4 }, (_, i) => [
      ...data.slice(i * 4, i * 4 + 4),
    ]);
  };
  const CLEAR = [0, 0, 0, 0];
  const RED = [255, 0, 0, 255];
  const BLUE = [0, 0, 255, 255];

  it('marks lost highlights red and shadows blue, and leaves the rest clear', () => {
    expect(drawn({ shadows: true, highlights: true })).toEqual([
      BLUE,
      RED,
      RED,
      CLEAR,
      CLEAR,
    ]);
    expect(drawn({ shadows: true, highlights: false })).toEqual([
      BLUE,
      CLEAR,
      BLUE,
      CLEAR,
      CLEAR,
    ]);
    expect(drawn({ shadows: false, highlights: true })).toEqual([
      CLEAR,
      RED,
      RED,
      CLEAR,
      CLEAR,
    ]);
  });

  it('alone, shows only which channels are lost: on black at the bright end, on white at the dark', () => {
    const all = pixels(
      [255, 255, 255],
      [255, 255, 9],
      [9, 9, 255],
      [0, 0, 0],
      [0, 0, 9],
      [9, 0, 9],
    );
    const colors = (view: 'highlights' | 'shadows') => {
      const data = clippedPicture(all, view);
      return Array.from({ length: 6 }, (_, i) =>
        [...data.slice(i * 4, i * 4 + 4)].join(' '),
      );
    };
    const black = '0 0 0 255';
    const white = '255 255 255 255';
    expect(colors('highlights')).toEqual([
      white,
      '255 255 0 255',
      '0 0 255 255',
      black,
      black,
      black,
    ]);
    expect(colors('shadows')).toEqual([
      white,
      white,
      white,
      black,
      '255 255 0 255',
      '0 255 0 255',
    ]);
  });
});
