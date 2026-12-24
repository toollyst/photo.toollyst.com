import { describe, expect, it } from 'vitest';

import {
  type GainPlace,
  placeOfOrientation,
  placeOfTransforms,
} from '../../src/codecs/gain-map-place';
import type { HeifInfo, HeifTransform } from '../../src/codecs/heif-file';
import { heifPicture } from '../../src/codecs/heif-picture';

/*
 * A gain map lies beside its front picture unturned: these say where in it
 * each place of the turned picture is, held to the turning itself.
 */

const W = 4;
const H = 3;

/** The number of the unturned pixel at `place` of (x, y) in a picture `width × height`. */
const numberAt = (
  [a, b, c, d, e, f]: GainPlace,
  x: number,
  y: number,
  width: number,
  height: number,
) => {
  const u = (x + 0.5) / width;
  const v = (y + 0.5) / height;
  return (
    Math.floor((d * u + e * v + f) * H) * W +
    Math.floor((a * u + b * v + c) * W)
  );
};

const every = (
  width: number,
  height: number,
  at: (x: number, y: number) => number,
) =>
  Array.from({ length: width * height }, (_, i) =>
    at(i % width, Math.floor(i / width)),
  );

describe('where a gain map is under its front picture', () => {
  const turn = (quarters: number): HeifTransform => ({
    kind: 'turn',
    quarters,
  });
  const mirror = (axis: 0 | 1): HeifTransform => ({ kind: 'mirror', axis });
  const ways: HeifTransform[][] = [
    [],
    [turn(1)],
    [turn(2)],
    [turn(3)],
    [mirror(0)],
    [mirror(1)],
    [turn(1), mirror(0)],
    [mirror(0), turn(1)],
    [turn(3), mirror(1)],
    [mirror(1), turn(3), mirror(0)],
  ];
  it.each(ways.map((way) => [way]))('a HEIF file turned %j', (transforms) => {
    const samples = new Uint16Array(W * H * 4);
    for (let i = 0; i < W * H; i++) samples[i * 4] = i;
    const info: HeifInfo = {
      codec: 'av1',
      bits: 8,
      transforms,
    };
    const turned = heifPicture(
      { width: W, height: H, data: samples, max: 255, transformed: false },
      info,
    );
    const { width, height, data } = turned;
    const place = placeOfTransforms(transforms);
    expect(
      every(width, height, (x, y) => numberAt(place, x, y, width, height)),
    ).toEqual(
      every(width, height, (x, y) =>
        Math.round(data[(y * width + x) * 4] * 255),
      ),
    );
  });

  // Exif: which side of the kept picture is seen at the top, and at the left.
  const seen: Record<number, (x: number, y: number) => [number, number]> = {
    1: (x, y) => [x, y],
    2: (x, y) => [W - 1 - x, y],
    3: (x, y) => [W - 1 - x, H - 1 - y],
    4: (x, y) => [x, H - 1 - y],
    5: (x, y) => [y, x],
    6: (x, y) => [y, H - 1 - x],
    7: (x, y) => [W - 1 - y, H - 1 - x],
    8: (x, y) => [W - 1 - y, x],
  };
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('a JPEG of orientation %i', (turned) => {
    const [width, height] = turned > 4 ? [H, W] : [W, H];
    const place = placeOfOrientation(turned);
    expect(
      every(width, height, (x, y) => numberAt(place, x, y, width, height)),
    ).toEqual(
      every(width, height, (x, y) => {
        const [column, row] = seen[turned](x, y);
        return row * W + column;
      }),
    );
  });

  it('an orientation no file may have is none', () => {
    expect(placeOfOrientation(9)).toEqual(placeOfOrientation(1));
  });
});
