import { describe, expect, it } from 'vitest';

import {
  luminanceOf,
  toLinearSigned,
  toSrgbSigned,
} from '../../src/core/color/color-space';
import { rawWhite } from '../../src/core/color/raw-develop';
import {
  type LightShot,
  lightAdded,
  lightOut,
  lightPlan,
} from '../../src/stack/light';

/*
 * "HDR (keeps the light)": light known beforehand, shot at −2, 0 and +2
 * stops, comes back at the reference's exposure wherever one shot kept it.
 */

const WIDTH = 256;
const HEIGHT = 48;

/** Light rising along each row from 1/64 to 8 times white, a tint a band of rows. */
const TINTS = [
  [1, 1, 1],
  [1, 0.8, 0.6],
  [0.7, 0.9, 1],
];
const scene = Array.from({ length: WIDTH * HEIGHT }, (_, p) => {
  const light = 2 ** (-6 + (9 * (p % WIDTH)) / (WIDTH - 1));
  const tint = TINTS[Math.floor((Math.floor(p / WIDTH) * 3) / HEIGHT)];
  // Each row a little on from the last: no light only at one level.
  const on = 1 + (Math.floor(p / WIDTH) % 16) / 500;
  return tint.map((t) => light * t * on);
});

const picture = (of: (light: number, c: number) => number) => {
  const data = new Float32Array(scene.length * 4).fill(1);
  for (const [p, light] of scene.entries()) {
    for (let c = 0; c < 3; c++) data[p * 4 + c] = of(light[c], c);
  }
  return data;
};

const eightBit = (v: number) => Math.round(Math.min(1, v) * 255) / 255;
const jpeg = (stops: number, curve = (v: number) => v): LightShot => ({
  data: picture((l) =>
    eightBit(curve(toSrgbSigned(Math.min(1, l * 2 ** stops)))),
  ),
  white: [1, 1, 1],
  camera: false,
  warp: null,
});

/** Every pixel merged, in light. */
function merged(shots: LightShot[]) {
  const { order, numbers } = lightPlan(shots, WIDTH, HEIGHT);
  const at = (k: number, p: number) =>
    Array.from(shots[k].data.subarray(p * 4, p * 4 + 3));
  return scene.map((_, p) => {
    let sum = [0, 0, 0, 0];
    for (const k of order) {
      sum = lightAdded(sum, at(k, p), at(0, p), numbers[k], k === 0);
    }
    return lightOut(sum).map(toLinearSigned);
  });
}

/** The farthest `got` is from `want` where `where` says, as a share of it. */
function farthest(
  got: number[][],
  want: (p: number) => number[],
  where: (p: number) => boolean,
) {
  let most = 0;
  for (const [p, pixel] of got.entries()) {
    if (!where(p)) continue;
    for (const [c, v] of want(p).entries()) {
      most = Math.max(most, Math.abs(pixel[c] / v - 1));
    }
  }
  return most;
}

/** The most a pixel falls from the one before it in its row while the scene's light rises, in 8-bit levels as it shows. */
function deepestFall(got: number[][]) {
  let most = 0;
  for (let p = 1; p < got.length; p++) {
    if (p % WIDTH === 0) continue;
    for (let c = 0; c < 3; c++) {
      const [before, now] = [got[p - 1][c], got[p][c]].map(toSrgbSigned);
      most = Math.max(most, (before - now) * 255);
    }
  }
  return most;
}

/** Half a level: what an 8-bit file rounds away. */
const HALF = 0.5;

const top = (p: number) => Math.max(...scene[p]);

describe('light put back together from a bracket', () => {
  it('8-bit sRGB: every light a shot kept, within 2 %, and never falling', () => {
    const got = merged([jpeg(0), jpeg(2), jpeg(-2)]);
    const kept = (p: number) => top(p) / 4 < 0.995;
    expect(farthest(got, (p) => scene[p], kept)).toBeLessThan(0.02);
    expect(Math.max(...got.map((c) => c[0]))).toBeGreaterThan(3.9);
    expect(deepestFall(got)).toBeLessThan(HALF);
  });

  it('camera data: the reference developed with its own gain, white balance and white of each file apart', () => {
    const counts = (l: number, stops: number, by: number) =>
      Math.round(Math.min(1, l * 2 ** stops * by) * 65535);
    // How the darkest file came out: another white level, another white balance.
    const off = [1.21, 1.18, 1.25];
    const camera = (stops: number, by = [1, 1, 1]): LightShot => ({
      data: picture((l, c) => toSrgbSigned(counts(l, stops, by[c]) / 65535)),
      white: [1, 1, 1],
      camera: true,
      warp: null,
    });
    // White of the camera at the light 1 of the scene; developed two stops up.
    const develop = { auto: false, exposure: 2, temperature: 20 };
    const white = rawWhite(develop, 1);
    const reference: LightShot = {
      data: picture((l, c) =>
        toSrgbSigned((counts(l, 0, 1) / 65535) * white[c]),
      ),
      white,
      camera: true,
      warp: null,
    };
    const got = merged([reference, camera(2), camera(-2, off)]);
    const want = (p: number) => scene[p].map((l, c) => l * white[c]);
    const kept = (p: number) =>
      Math.max(...scene[p].map((l, c) => (l * off[c]) / 4)) < 0.999;
    expect(farthest(got, want, kept)).toBeLessThan(0.02);
    expect(deepestFall(got)).toBeLessThan(0.01);
  });

  it('JPEGs with a tone curve: the reference’s look where it is not clipped, light past white kept, never falling', () => {
    // An S curve over sRGB, as cameras make a JPEG.
    const curve = (v: number) => 0.5 * v + 0.5 * v * v * (3 - 2 * v);
    const shots = [jpeg(0, curve), jpeg(2, curve), jpeg(-2, curve)];
    const got = merged(shots);
    const look = (p: number) =>
      Array.from(shots[0].data.subarray(p * 4, p * 4 + 3), toLinearSigned);
    const inside = (p: number) =>
      Math.max(...shots[0].data.subarray(p * 4, p * 4 + 3)) < 1;
    const bright = (rgb: number[]) => [luminanceOf(rgb)];
    expect(
      farthest(got.map(bright), (p) => bright(look(p)), inside),
    ).toBeLessThan(0.02);
    // Each channel nearer than the level it was rounded to.
    for (const [p, pixel] of got.entries()) {
      if (!inside(p)) continue;
      for (const [c, v] of pixel.entries()) {
        const level = shots[0].data[p * 4 + c] * 255;
        expect(Math.abs(toSrgbSigned(v) * 255 - level)).toBeLessThan(HALF);
      }
    }
    // What the reference clipped keeps its steps past white.
    expect(Math.max(...got.map((c) => c[0]))).toBeGreaterThan(2);
    expect(deepestFall(got)).toBeLessThan(HALF);
  });

  it('JPEGs whose tone curve lies flat before white: the reference’s last levels keep its look too', () => {
    // Clipped at 0.87 of its white, and slow to get there.
    const curve = (v: number) => {
      const x = Math.min(1, v * 1.15);
      return 0.8 * x * x * (3 - 2 * x) + 0.2 * x;
    };
    for (const stops of [
      [0, -3],
      [0, 2, -2],
      [2, 0, -2],
      [0, -1, 1],
    ]) {
      const shots = stops.map((each) => jpeg(each, curve));
      const got = merged(shots);
      const level = (p: number) =>
        Array.from(shots[0].data.subarray(p * 4, p * 4 + 3), (v) => v * 255);
      // From 200 on: darker, 8 bits themselves round away more than 2 %.
      const bright = (p: number) =>
        Math.max(...level(p)) < 254.5 && Math.min(...level(p)) > 200;
      const light = (rgb: number[]) => [luminanceOf(rgb)];
      expect(
        farthest(
          got.map(light),
          (p) => light(level(p).map((v) => toLinearSigned(v / 255))),
          bright,
        ),
        `${stops}`,
      ).toBeLessThan(0.02);
      expect(Math.max(...got.map((c) => c[0])), `${stops}`).toBeGreaterThan(
        1.5,
      );
      expect(deepestFall(got), `${stops}`).toBeLessThan(HALF);
    }
  });

  it('ringing round a blown sky and a passer-by do not show in it', () => {
    const shots = [jpeg(0), jpeg(-2)];
    // Two stops past white, but one pixel of the reference says 250.
    const p = scene.findIndex((l) => l[0] > 2.5 && l[1] > 2.5);
    shots[0].data.set([250 / 255, 1, 1], p * 4);
    expect(merged(shots)[p][0] / scene[p][0]).toBeCloseTo(1, 1);
  });

  it('a bracket too wide to share light with the reference goes by the shot between; one of nothing is left out', () => {
    const black: LightShot = {
      ...jpeg(0),
      data: new Float32Array(scene.length * 4),
    };
    const shots = [jpeg(0), jpeg(-9), jpeg(-5), black];
    const { order, numbers } = lightPlan(shots, WIDTH, HEIGHT);
    expect(order).toEqual([1, 2, 0]);
    expect(Math.log2(numbers[1][0])).toBeCloseTo(9, 0);
  });
});
