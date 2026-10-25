import { describe, expect, it } from 'vitest';

import { seededRandom } from '../../src/render/random';
import { inpaint } from '../../src/retouch/patch-match';
import type { LevelPixels, Pixels } from '../../src/retouch/pixels';
import { boxHole, discHole } from './helpers';
import { inpaint as before } from './patch-match-oracle';

/*
 * The fill made faster gives the very same fill: every bit of every value,
 * bytes and float levels, against the fill as it was (the oracle, kept
 * word for word). Holes of many shapes and places (at the picture's edge,
 * in parts, past half a level's room), seeds, sampling areas, alpha that
 * varies, light past white and below black.
 */

/** A textured picture: stripes, blobs and grain, so matches differ. */
function textured(width: number, height: number, seed: number) {
  const random = seededRandom(seed);
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const stripe = (x + 2 * y) % 11 < 5 ? 60 : 0;
      data[i] = 40 + stripe + 120 * Math.sin(x / 13) ** 2 + random() * 9;
      data[i + 1] = 90 + 80 * Math.cos(y / 17) + random() * 9;
      data[i + 2] = 30 + ((x * y) % 97) + random() * 9;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

const bytesOf = (levels: LevelPixels): Pixels => ({
  width: levels.width,
  height: levels.height,
  data: Uint8ClampedArray.from(levels.data),
});

function ellipseHole(
  width: number,
  height: number,
  box: { x: number; y: number; width: number; height: number },
) {
  const hole = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5 - box.x - box.width / 2) / (box.width / 2);
      const v = (y + 0.5 - box.y - box.height / 2) / (box.height / 2);
      if (u * u + v * v <= 1) hole[y * width + x] = 1;
    }
  }
  return hole;
}

const union = (...holes: Uint8Array[]) =>
  holes.reduce((all, hole) => all.map((v, i) => v | hole[i]));

/** Where the two arrays differ, bit for bit (NaN payloads and -0 too). */
function apart(a: ArrayLike<number>, b: ArrayLike<number>) {
  expect(a.length).toBe(b.length);
  const x = new Float32Array(a.length);
  const y = new Float32Array(b.length);
  x.set(a);
  y.set(b);
  const xs = new Uint32Array(x.buffer);
  const ys = new Uint32Array(y.buffer);
  let count = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] !== ys[i]) count++;
  return count;
}

const [W, H] = [180, 140];
const HOLES: Record<string, Uint8Array> = {
  ellipse: ellipseHole(W, H, { x: 70, y: 40, width: 34, height: 30 }),
  box: boxHole(W, H, { x: 20, y: 30, width: 24, height: 18 }),
  'at the edge': union(
    boxHole(W, H, { x: 0, y: 0, width: 14, height: 30 }),
    boxHole(W, H, { x: 150, y: 125, width: 30, height: 15 }),
  ),
  'in parts': union(
    discHole(W, H, 40, 100, 9),
    discHole(W, H, 130, 30, 12),
    boxHole(W, H, { x: 100, y: 90, width: 3, height: 40 }),
  ),
  'a dot': boxHole(W, H, { x: 90, y: 70, width: 1, height: 1 }),
  wide: ellipseHole(W, H, { x: 10, y: 50, width: 160, height: 26 }),
};

describe('the faster fill', () => {
  const picture = textured(W, H, 5);

  for (const [name, hole] of Object.entries(HOLES)) {
    for (const seed of [1, 7]) {
      it(`fills ${name} as before, seed ${seed}, on levels and bytes`, () => {
        const now = inpaint(picture, hole, { seed });
        expect(apart(now.data, before(picture, hole, { seed }).data)).toBe(0);
        const bytes = bytesOf(picture);
        const nowBytes = inpaint(bytes, hole, { seed });
        expect(nowBytes.data).toBeInstanceOf(Uint8ClampedArray);
        expect(nowBytes.data).toEqual(before(bytes, hole, { seed }).data);
      });
    }
  }

  it('fills as before away from a sampling area, and only in one', () => {
    const hole = HOLES.ellipse;
    const left = boxHole(W, H, { x: 0, y: 0, width: 60, height: H });
    const right = left.map((v, i) => (v || hole[i] ? 0 : 1));
    for (const avoid of [left, right]) {
      expect(
        apart(
          inpaint(picture, hole, { seed: 3, avoid }).data,
          before(picture, hole, { seed: 3, avoid }).data,
        ),
      ).toBe(0);
    }
  });

  it('fills as before where alpha varies and light is past white and black', () => {
    const odd = textured(W, H, 9);
    const random = seededRandom(11);
    for (let i = 0; i < odd.data.length; i += 4) {
      odd.data[i] = odd.data[i] * 2.4 - 120;
      odd.data[i + 3] = i % 12 === 0 ? 255 : 120 + random() * 135;
    }
    for (const name of ['ellipse', 'at the edge', 'in parts']) {
      const hole = HOLES[name];
      expect(
        apart(
          inpaint(odd, hole, { seed: 2 }).data,
          before(odd, hole, { seed: 2 }).data,
        ),
      ).toBe(0);
    }
  });

  it('fills as before where every alpha but the hole is the same', () => {
    const flat = textured(W, H, 4);
    const hole = HOLES.ellipse;
    for (let i = 0; i < hole.length; i++) {
      if (hole[i]) flat.data[i * 4 + 3] = 30;
    }
    expect(
      apart(
        inpaint(flat, hole, { seed: 4 }).data,
        before(flat, hole, { seed: 4 }).data,
      ),
    ).toBe(0);
  });

  it('fills a bigger picture as before, through every level', () => {
    const big = textured(520, 380, 2);
    const hole = ellipseHole(520, 380, {
      x: 210,
      y: 120,
      width: 90,
      height: 80,
    });
    expect(
      apart(
        inpaint(big, hole, { seed: 1 }).data,
        before(big, hole, { seed: 1 }).data,
      ),
    ).toBe(0);
  });

  it('fills in place the same, handing back the picture’s own levels', () => {
    const hole = HOLES.ellipse;
    const expected = before(picture, hole, { seed: 1 }).data;
    const own = { ...picture, data: picture.data.slice() };
    const filled = inpaint(own, hole, { seed: 1, inPlace: true });
    expect(filled.data).toBe(own.data);
    expect(apart(filled.data, expected)).toBe(0);
    // Not in place: the picture is left as it was.
    const kept = picture.data.slice();
    inpaint(picture, hole, { seed: 1 });
    expect(apart(picture.data, kept)).toBe(0);
  });

  it('leaves a picture without a hole as it is', () => {
    const none = new Uint8Array(W * H);
    const filled = inpaint(picture, none);
    expect(filled.data).not.toBe(picture.data);
    expect(apart(filled.data, picture.data)).toBe(0);
  });
});
