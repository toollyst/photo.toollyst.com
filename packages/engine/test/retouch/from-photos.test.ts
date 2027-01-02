import { describe, expect, it } from 'vitest';
import {
  filledFromPhotos,
  NO_PHOTO,
  NOT_ALL_THERE,
  NOT_THERE,
  type OtherShot,
  placedShots,
  readThrough,
} from '../../src/retouch/from-photos';
import type { LevelPixels, PixelBox } from '../../src/retouch/pixels';
import { applyH, type Homography, invertH } from '../../src/stack/homography';

/*
 * Scenes worked out from a formula, so a second shot of one is exact: taken
 * from a little elsewhere, lighter, of another size.
 */

const noise = (x: number, y: number, seed: number) => {
  const at = (i: number, j: number) => {
    let h = Math.imul(i * 374761393 + j * 668265263 + seed * 1442695041, 1);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const s = (t: number) => t * t * (3 - 2 * t);
  const tx = s(x - x0);
  const ty = s(y - y0);
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
  const low = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
  return top + (low - top) * ty;
};

/** The place, a color at every point. */
const scene =
  (seed = 1) =>
  (x: number, y: number) => {
    const all =
      40 +
      80 * noise(x / 45, y / 45, seed) +
      60 * noise(x / 11, y / 11, seed + 1);
    const warm = 20 * noise(x / 90, y / 90, seed + 2);
    return [all + warm, all, all + 20 - warm];
  };

type Scene = ReturnType<typeof scene>;

function shot(
  of: Scene,
  width: number,
  height: number,
  map: Homography,
  light = [1, 1, 1],
): LevelPixels {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [sx, sy] = applyH(map, x, y);
      const color = of(sx, sy);
      for (let c = 0; c < 3; c++)
        data[(y * width + x) * 4 + c] = color[c] * light[c];
      data[(y * width + x) * 4 + 3] = 255;
    }
  return { width, height, data };
}

const cut = (from: LevelPixels, box: PixelBox): LevelPixels => {
  const data = new Float32Array(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const at = ((y + box.y) * from.width + box.x) * 4;
    data.set(from.data.subarray(at, at + box.width * 4), y * box.width * 4);
  }
  return { width: box.width, height: box.height, data };
};

const grayAt = (from: LevelPixels, side: number) => {
  const by = Math.min(1, side / Math.max(from.width, from.height));
  const width = Math.round(from.width * by);
  const height = Math.round(from.height * by);
  const small = readThrough(
    from,
    [from.width / width, 0, 0, 0, from.height / height, 0, 0, 0, 1],
    width,
    height,
  );
  const data = new Float32Array(width * height);
  for (let p = 0; p < data.length; p++)
    data[p] =
      (small.data[p * 4] + small.data[p * 4 + 1] + small.data[p * 4 + 2]) / 765;
  return { width, height, data };
};

const other = (pixels: LevelPixels): OtherShot => ({
  width: pixels.width,
  height: pixels.height,
  gray: async (side) => grayAt(pixels, side),
  read: async (box, width, height) => {
    const part = cut(pixels, box);
    return width === box.width
      ? part
      : readThrough(
          part,
          [box.width / width, 0, 0, 0, box.height / height, 0, 0, 0, 1],
          width,
          height,
        );
  },
});

const W = 480;
const H = 360;
const HOLE = { x: 200, y: 130, width: 80, height: 110 };
const AREA = { x: 120, y: 60, width: 240, height: 250 };

/** A shot with someone standing in it, as the one to fill. */
function withSomeone(clean: LevelPixels) {
  const data = clean.data.slice();
  const hole = new Uint8Array(AREA.width * AREA.height);
  for (let y = HOLE.y; y < HOLE.y + HOLE.height; y++)
    for (let x = HOLE.x; x < HOLE.x + HOLE.width; x++) {
      const at = (y * clean.width + x) * 4;
      data[at] = 230;
      data[at + 1] = 20 + ((x * 7 + y * 3) % 60);
      data[at + 2] = 90;
      hole[(y - AREA.y) * AREA.width + x - AREA.x] = 1;
    }
  const picture = { ...clean, data };
  return { picture, area: AREA, around: cut(picture, AREA), hole };
}

const filled = async (
  { picture, ...place }: ReturnType<typeof withSomeone>,
  shots: LevelPixels[],
) =>
  filledFromPhotos(
    place,
    await placedShots(picture, grayAt(picture, 1024), shots.map(other)),
  );

/** How far the filled hole is from what was behind, in levels: the mean. */
function off(made: LevelPixels, clean: LevelPixels, hole: Uint8Array) {
  const there = cut(clean, AREA);
  let sum = 0;
  let n = 0;
  for (let p = 0; p < hole.length; p++) {
    if (!hole[p]) continue;
    for (let c = 0; c < 3; c++) {
      sum += Math.abs(made.data[p * 4 + c] - there.data[p * 4 + c]);
      n++;
    }
  }
  return sum / n;
}

const HERE: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Held a little elsewhere: turned 1.5°, moved 14 and −9 px, leaning a little. */
const ELSEWHERE: Homography = [
  Math.cos(0.026),
  -Math.sin(0.026),
  14,
  Math.sin(0.026),
  Math.cos(0.026),
  -9,
  2e-5,
  -1e-5,
  1,
];

describe('a hole filled from another shot', () => {
  const place = scene();
  const clean = shot(place, W, H, HERE);

  it('shows what was behind, from a shot held elsewhere in other light', async () => {
    const there = shot(place, W, H, ELSEWHERE, [1.25, 1.2, 1.1]);
    const fill = withSomeone(clean);
    const made = await filled(fill, [there]);
    expect(off(made, clean, fill.hole)).toBeLessThan(1.5);
    // Nothing but the hole is touched.
    for (let p = 0; p < fill.hole.length; p++) {
      if (!fill.hole[p]) expect(made.data[p * 4]).toBe(fill.around.data[p * 4]);
    }
  });

  it('takes a shot with more pixels, and one cropped', async () => {
    const big = shot(place, W * 2, H * 2, [0.5, 0, 0, 0, 0.5, 0, 0, 0, 1]);
    const cropped = shot(place, 400, 300, [1, 0, 60, 0, 1, 40, 0, 0, 1]);
    for (const there of [big, cropped]) {
      const fill = withSomeone(clean);
      const made = await filled(fill, [there]);
      expect(off(made, clean, fill.hole)).toBeLessThan(2);
    }
  });

  it('picks the shot that fits, and the rest from the next', async () => {
    const stranger = shot(scene(50), W, H, HERE);
    // Shows but the left half of the hole.
    const half = shot(place, 240, H, HERE);
    const there = shot(place, W, H, ELSEWHERE);
    const fill = withSomeone(clean);
    const made = await filled(fill, [stranger, half, there]);
    expect(off(made, clean, fill.hole)).toBeLessThan(1.5);
  });

  it('fills a plain wall, where no points are shared', async () => {
    const wall: Scene = (x, y) =>
      [0, 8, 16].map((c) => 120 + x / 20 + y / 30 + c);
    const plain = shot(wall, W, H, HERE);
    const fill = withSomeone(plain);
    const made = await filled(fill, [shot(wall, W, H, HERE, [0.9, 0.9, 0.95])]);
    expect(off(made, plain, fill.hole)).toBeLessThan(1);
  });

  it('says what to do when none shows the place', async () => {
    const fill = withSomeone(clean);
    await expect(filled(fill, [])).rejects.toThrow(NO_PHOTO);
    await expect(filled(fill, [shot(scene(50), W, H, HERE)])).rejects.toThrow(
      NOT_THERE,
    );
    await expect(filled(fill, [shot(place, 240, H, HERE)])).rejects.toThrow(
      NOT_ALL_THERE,
    );
  });
});

it('a map back is the map undone', () => {
  const [x, y] = applyH(ELSEWHERE, 50, 60);
  const back = applyH(invertH(ELSEWHERE) ?? HERE, x, y);
  expect(back[0]).toBeCloseTo(50);
  expect(back[1]).toBeCloseTo(60);
});
