import { describe, expect, it } from 'vitest';
import { toLinear, toSrgb } from '../../src/core/color/color-space';
import type { LevelPixels } from '../../src/retouch/pixels';
import { withoutReflection } from '../../src/retouch/reflection';

/* A sharp scene behind a glass, and a lamp the glass shows over it, out of focus. */

const W = 300;
const H = 220;

const sceneAt = (x: number, y: number) =>
  // Boards, dark and light, with a dark gap between them.
  x % 75 < 4 || y % 55 < 4
    ? 0.03
    : (Math.floor(x / 75) + Math.floor(y / 55)) % 2
      ? 0.3
      : 0.08;
const lampAt = (x: number, y: number) =>
  0.3 * Math.exp(-(((x - 150) / 42) ** 2) - ((y - 110) / 34) ** 2);

function picture(lamp: number): LevelPixels {
  const data = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const light = sceneAt(x, y) + lamp * lampAt(x, y);
      const at = (y * W + x) * 4;
      // The lamp is warm.
      data[at] = 255 * toSrgb(light);
      data[at + 1] = 255 * toSrgb(sceneAt(x, y) + lamp * 0.8 * lampAt(x, y));
      data[at + 2] = 255 * toSrgb(sceneAt(x, y) + lamp * 0.5 * lampAt(x, y));
      data[at + 3] = 255;
    }
  return { width: W, height: H, data };
}

const round = () => {
  const hole = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (((x - 150) / 125) ** 2 + ((y - 110) / 95) ** 2 < 1)
        hole[y * W + x] = 1;
  return hole;
};

/** How far apart two are in the hole, in light: the root of the mean square. */
function apart(a: LevelPixels, b: LevelPixels, hole: Uint8Array) {
  let sum = 0;
  let n = 0;
  for (let p = 0; p < hole.length; p++) {
    if (!hole[p]) continue;
    for (let c = 0; c < 3; c++) {
      sum +=
        (toLinear(a.data[p * 4 + c] / 255) -
          toLinear(b.data[p * 4 + c] / 255)) **
        2;
      n++;
    }
  }
  return Math.sqrt(sum / n);
}

describe('a reflection taken off', () => {
  const hole = round();
  const scene = picture(0);
  const seen = picture(1);

  it('leaves less than half of it, and the scene’s own lines', () => {
    const made = withoutReflection(seen, hole, 1);
    expect(apart(made, scene, hole)).toBeLessThan(apart(seen, scene, hole) / 2);
    // The edge of a board is as strong as it was.
    const at = (from: LevelPixels, x: number) =>
      toLinear(from.data[(95 * W + x) * 4] / 255);
    expect(at(made, 162) - at(made, 151)).toBeCloseTo(
      at(scene, 162) - at(scene, 151),
      1,
    );
  });

  it('is less by as much as asked, and nothing at none', () => {
    expect(withoutReflection(seen, hole, 0).data).toEqual(seen.data);
    const half = withoutReflection(seen, hole, 0.5);
    const all = withoutReflection(seen, hole, 1);
    const center = (110 * W + 160) * 4;
    expect(half.data[center]).toBeLessThan(seen.data[center]);
    expect(half.data[center]).toBeGreaterThan(all.data[center]);
  });

  it('touches nothing outside, and makes nothing of no place', () => {
    const made = withoutReflection(seen, hole, 1);
    for (let p = 0; p < hole.length; p++) {
      if (!hole[p]) expect(made.data[p * 4]).toBe(seen.data[p * 4]);
    }
    expect(withoutReflection(seen, new Uint8Array(W * H), 1).data).toEqual(
      seen.data,
    );
  });

  it('never goes below nothing', () => {
    for (const value of withoutReflection(seen, hole, 1).data) {
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });
});
