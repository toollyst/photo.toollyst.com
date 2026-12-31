import { describe, expect, it } from 'vitest';

import { type Rotation, rotationOf } from '../../src/stack/cameras';
import { multiplyH } from '../../src/stack/homography';
import {
  grayOf,
  type PanoramaPlan,
  type Pixels,
  panoramaBounds,
  planPanorama,
  stitch,
} from '../../src/stack/panorama';

/*
 * Shots of a scene all round, drawn from a known camera: what stitching
 * them again gives is measured against the scene itself.
 */

const RAD = Math.PI / 180;

/** A scene in every direction: soft patches of color and a fine weave, by its longitude and latitude. */
const patches = (() => {
  let seed = 5;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return Array.from({ length: 5200 }, () => {
    const lat = Math.asin(next() * 1.8 - 0.9);
    const lon = (next() * 2 - 1) * Math.PI;
    const flat = Math.cos(lat);
    return {
      at: [flat * Math.sin(lon), Math.sin(lat), flat * Math.cos(lon)],
      size: 0.012 + next() * 0.05,
      color: [next(), next(), next()].map((v) => 40 + v * 175),
    };
  });
})();
const CELL = 0.08;
/** A cell's number, each of its places from −14 to 13. */
const keyOf = (i: number, j: number, k: number) =>
  ((i + 14) * 28 + j + 14) * 28 + k + 14;
const cells = new Map<number, number[]>();
patches.forEach(({ at }, p) => {
  // A patch reaches no farther than the next cell; the last ones lie on top.
  const [x, y, z] = at.map((c) => Math.floor(c / CELL));
  for (let n = 0; n < 27; n++) {
    const key = keyOf(
      x + (n % 3) - 1,
      y + (Math.floor(n / 3) % 3) - 1,
      z + Math.floor(n / 9) - 1,
    );
    const there = cells.get(key);
    if (there) there.unshift(p);
    else cells.set(key, [p]);
  }
});
const GROUND = [120, 130, 140];

function sceneAt(x: number, y: number, z: number, out: number[]) {
  const long = Math.hypot(x, y, z);
  const [u, v, w] = [x / long, y / long, z / long];
  const top = cells
    .get(
      keyOf(Math.floor(u / CELL), Math.floor(v / CELL), Math.floor(w / CELL)),
    )
    ?.find((p) => {
      const { at, size } = patches[p];
      return (
        Math.abs(at[0] - u) < size &&
        Math.abs(at[1] - v) < size &&
        Math.abs(at[2] - w) < size
      );
    });
  const color = top === undefined ? GROUND : patches[top].color;
  for (let c = 0; c < 3; c++) out[c] = color[c];
}

const looking = (yaw: number, pitch = 0, roll = 0): Rotation =>
  multiplyH(
    rotationOf([0, 0, -roll * RAD]),
    multiplyH(rotationOf([pitch * RAD, 0, 0]), rotationOf([0, -yaw * RAD, 0])),
  );

type Shot = { r: Rotation; gain?: number };

/** What the camera sees, `width` × `height`, each pixel the mean of four. */
function shotOf(
  { r, gain = 1 }: Shot,
  width: number,
  height: number,
  f: number,
) {
  const data = new Uint8ClampedArray(width * height * 4);
  const color = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0];
      for (const [dx, dy] of [
        [-0.25, -0.25],
        [0.25, -0.25],
        [-0.25, 0.25],
        [0.25, 0.25],
      ]) {
        const a = x + dx - width / 2;
        const b = y + dy - height / 2;
        sceneAt(
          r[0] * a + r[3] * b + r[6] * f,
          r[1] * a + r[4] * b + r[7] * f,
          r[2] * a + r[5] * b + r[8] * f,
          color,
        );
        for (let c = 0; c < 3; c++) sum[c] += color[c] / 4;
      }
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = sum[c] * gain;
      data[o + 3] = 255;
    }
  }
  return { data, width, height } satisfies Pixels;
}

/** The mean difference of a panorama from the scene, its middle `turn` degrees from the scene's front. */
function off(out: Pixels, plan: PanoramaPlan, turn: number) {
  const { minX, minY } = panoramaBounds(plan);
  const f = plan.focal ?? 1;
  let sum = 0;
  let count = 0;
  const color = [0, 0, 0];
  for (let y = 6; y < out.height - 6; y += 11) {
    for (let x = 6; x < out.width - 6; x += 11) {
      const at = (y * out.width + x) * 4;
      if (out.data[at + 3] < 255) continue;
      const lon = (minX + x) / f + turn * RAD;
      const v = (minY + y) / f;
      if (plan.layout === 'cylindrical') {
        sceneAt(Math.sin(lon), v, Math.cos(lon), color);
      } else {
        sceneAt(
          Math.cos(v) * Math.sin(lon),
          Math.sin(v),
          Math.cos(v) * Math.cos(lon),
          color,
        );
      }
      for (let c = 0; c < 3; c++) sum += Math.abs(out.data[at + c] - color[c]);
      count += 3;
    }
  }
  return sum / count;
}

/** The turn from the scene's front that lays the panorama best on it. */
function best(out: Pixels, plan: PanoramaPlan, near: number) {
  let least = { turn: near, by: Number.POSITIVE_INFINITY };
  for (const step of [1, 0.2, 0.05]) {
    const middle = least.turn;
    for (let k = -5; k <= 5; k++) {
      const turn = middle + k * step;
      const by = off(out, plan, turn);
      if (by < least.by) least = { turn, by };
    }
  }
  return least;
}

describe('a sweep stitched again', () => {
  it('is the scene: five leaning shots of different light, round a cylinder', () => {
    const shots = [-50, -25, 0, 25, 50].map((yaw, k) =>
      shotOf(
        {
          r: looking(yaw, 3 * Math.sin(k * 2), 2 * Math.cos(k * 3)),
          gain: [1, 0.9, 1, 1.08, 0.94][k],
        },
        360,
        300,
        330,
      ),
    );
    const plan = planPanorama(shots.map(grayOf), 'auto');
    expect(plan.layout).toBe('cylindrical');
    expect(plan.dropped).toEqual([]);
    expect(Math.abs((plan.focal ?? 0) / 330 - 1)).toBeLessThan(0.02);
    const out = stitch(shots, plan);
    // Its edges between patches are a pixel wide; the rest is the scene's color.
    expect(best(out, plan, 0).by).toBeLessThan(10);
  });

  it('rows above each other go round a sphere', () => {
    const shots = [-20, 20].flatMap((pitch) =>
      [-45, -15, 15, 45].map((yaw) =>
        shotOf({ r: looking(yaw, pitch) }, 240, 240, 200),
      ),
    );
    const plan = planPanorama(shots.map(grayOf), 'auto');
    expect(plan.layout).toBe('spherical');
    expect(plan.dropped).toEqual([]);
    const out = stitch(shots, plan);
    expect(best(out, plan, 0).by).toBeLessThan(10);
  });

  it('who walked through is there whole or not at all', () => {
    const shots = [-20, 0, 20].map((yaw) =>
      shotOf({ r: looking(yaw) }, 360, 300, 330),
    );
    // Someone in the overlap of the first two, in the second shot alone.
    const [x0, y0, w, h] = [40, 90, 46, 150];
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        shots[1].data.set([250, 20, 20, 255], (y * 360 + x) * 4);
      }
    }
    const plan = planPanorama(shots.map(grayOf), 'cylindrical');
    const out = stitch(shots, plan);
    let whole = 0;
    let half = 0;
    for (let p = 0; p < out.data.length; p += 4) {
      const red = out.data[p] - Math.max(out.data[p + 1], out.data[p + 2]);
      if (red > 210) whole++;
      else if (red > 150) half++;
    }
    const all = w * h;
    // Whole (or gone), but for the pixels of an edge: never half seen through.
    expect(whole < all * 0.05 || whole > all * 0.8, `${whole} of ${all}`).toBe(
      true,
    );
    expect(half).toBeLessThan(all * 0.1);
  });
});
