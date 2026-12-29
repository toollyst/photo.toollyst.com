import { describe, expect, it } from 'vitest';

import { alignAffine, warpLayer } from '../../src/stack/align';
import { exposureFusion, focusStack, stackPixels } from '../../src/stack/merge';
import {
  collapse,
  type Layer,
  laplacianPyramid,
} from '../../src/stack/pyramid';

const W = 96;
const H = 72;

/** A smooth scene with detail, as a function of place. */
const scene = (x: number, y: number) =>
  0.5 +
  0.2 * Math.sin(x / 5) * Math.cos(y / 7) +
  0.15 * Math.sin((x + 2 * y) / 3.3) +
  0.1 * Math.cos((x * x) / 400 + y / 4);

function rgb(value: (x: number, y: number) => [number, number, number]): Layer {
  const data = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) data.set(value(x, y), (y * W + x) * 3);
  }
  return { width: W, height: H, channels: 3, data };
}

const at = (image: Layer, x: number, y: number) =>
  Array.from(image.data.slice((y * W + x) * 3, (y * W + x) * 3 + 3));

describe('pyramids', () => {
  it('a Laplacian pyramid collapses back to the picture', () => {
    const image = rgb((x, y) => [scene(x, y), scene(y, x), 0.3]);
    const back = collapse(laplacianPyramid(image, 4));
    for (let i = 0; i < image.data.length; i += 97) {
      expect(back.data[i]).toBeCloseTo(image.data[i], 4);
    }
  });
});

describe('aligning', () => {
  const gray = (f: (x: number, y: number) => number) => {
    const out = new Float32Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) out[y * W + x] = f(x, y);
    return out;
  };

  it('finds a shift and a small turn, even across exposures', () => {
    const turn = (1.5 * Math.PI) / 180;
    const [dx, dy] = [3.4, -2.2];
    // The moving picture shows the scene moved: its (x, y) shows the scene at …
    const moved = (x: number, y: number) => {
      const cx = x - W / 2 - dx;
      const cy = y - H / 2 - dy;
      return [
        Math.cos(-turn) * cx - Math.sin(-turn) * cy + W / 2,
        Math.sin(-turn) * cx + Math.cos(-turn) * cy + H / 2,
      ];
    };
    const reference = gray(scene);
    // Darker and with more contrast: another exposure.
    const moving = gray((x, y) => {
      const [sx, sy] = moved(x, y);
      return Math.min(1, scene(sx, sy) ** 1.6 * 0.7);
    });
    const warp = alignAffine(reference, moving, W, H);
    // A point of the reference is found where the moving picture shows it.
    for (const [x, y] of [
      [30, 30],
      [60, 40],
    ]) {
      const fx = warp[0] * x + warp[2] * y + warp[4];
      const fy = warp[1] * x + warp[3] * y + warp[5];
      // Where the moving picture shows the scene at (x, y).
      const cx = x - W / 2;
      const cy = y - H / 2;
      const ex = Math.cos(turn) * cx - Math.sin(turn) * cy + W / 2 + dx;
      const ey = Math.sin(turn) * cx + Math.cos(turn) * cy + H / 2 + dy;
      expect(Math.hypot(fx - ex, fy - ey)).toBeLessThan(0.6);
    }
    const { covered } = warpLayer(
      { width: W, height: H, channels: 1, data: moving },
      warp,
    );
    expect(covered[0]).toBe(0);
    expect(covered[(H >> 1) * W + (W >> 1)]).toBe(1);
  });
});

describe('merging', () => {
  it('exposure fusion takes each part from the exposure that shows it', () => {
    // The scene: a dark left half and a bright right half.
    const truth = (x: number) => (x < W / 2 ? 0.08 : 0.85);
    const shoot = (ev: number) =>
      rgb((x) => {
        const v = Math.min(1, truth(x) * 2 ** ev);
        return [v, v * 0.95, v * 0.9];
      });
    const dark = shoot(-0.5);
    const bright = shoot(2.5);
    const fused = exposureFusion([dark, bright]);
    const [shadow] = at(fused, 10, 30);
    const [light] = at(fused, 80, 30);
    // Shadows lifted from the bright shot; highlights kept from the dark one.
    expect(shadow).toBeGreaterThan(at(dark, 10, 30)[0] + 0.15);
    expect(light).toBeLessThan(0.95);
    expect(light).toBeGreaterThan(shadow);
  });

  it('focus stacking keeps the sharp half of each', () => {
    const sharp = (x: number, y: number) => ((x + y) % 2 ? 0.8 : 0.2);
    const soft = () => 0.5;
    const near = rgb((x, y) => {
      const v = x < W / 2 ? sharp(x, y) : soft();
      return [v, v, v];
    });
    const far = rgb((x, y) => {
      const v = x >= W / 2 ? sharp(x, y) : soft();
      return [v, v, v];
    });
    const stacked = focusStack([near, far]);
    const swing = (x: number) =>
      Math.abs(at(stacked, x, 30)[0] - at(stacked, x + 1, 30)[0]);
    expect(swing(15)).toBeGreaterThan(0.4);
    expect(swing(75)).toBeGreaterThan(0.4);
  });

  it('focus stacking tells soft detail from grain every shot has', () => {
    // Detail many pixels wide, as a shot past its lens's sharpness holds, under as much grain in both.
    const detail = (x: number, y: number) =>
      0.12 * Math.sin(x / 2.2) * Math.cos(y / 2.5);
    let seed = 5;
    const grain = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647 - 0.5) * 0.08;
    };
    const shot = (sharp: (x: number) => boolean) =>
      rgb((x, y) => {
        const v = 0.5 + detail(x, y) * (sharp(x) ? 1 : 0.1) + grain();
        return [v, v, v];
      });
    const stacked = focusStack([
      shot((x) => x < W / 2),
      shot((x) => x >= W / 2),
    ]);
    // How much of the detail is there, by what of it the picture holds.
    let held = 0;
    let all = 0;
    for (let y = 8; y < H - 8; y++) {
      for (let x = 8; x < W - 8; x++) {
        if (Math.abs(x - W / 2) < 10) continue;
        held += (at(stacked, x, y)[0] - 0.5) * detail(x, y);
        all += detail(x, y) ** 2;
      }
    }
    expect(held / all).toBeGreaterThan(0.95);
  });

  it('a median stack clears what moves', () => {
    const shots = [10, 30, 50, 70, 85].map((spot) =>
      rgb((x, y) => {
        const person = Math.abs(x - spot) < 5 && Math.abs(y - 36) < 10;
        const v = person ? 0.9 : 0.3;
        return [v, v, v];
      }),
    );
    const median = stackPixels(shots, 'median');
    for (const x of [10, 30, 50, 70, 85])
      expect(at(median, x, 36)[0]).toBeCloseTo(0.3);
    expect(at(stackPixels(shots, 'lighten'), 30, 36)[0]).toBeCloseTo(0.9);
    expect(at(stackPixels(shots, 'mean'), 30, 36)[0]).toBeCloseTo(0.42);
  });
});

describe('merging the GPU engine’s floats', () => {
  it('keeps light past white the shots hold, and rings no further', () => {
    const shoot = (gain: number) =>
      rgb((x, y) => {
        const v = (0.4 + 0.3 * Math.sin(x / 4) * Math.cos(y / 5)) * gain;
        return [v, v, v];
      });
    const focused = focusStack([shoot(2), shoot(2.5)]);
    let most = 0;
    for (const v of focused.data) most = Math.max(most, v);
    expect(most).toBeGreaterThan(1.5);
    expect(most).toBeLessThanOrEqual(0.7 * 2.5 + 1e-6);
    const fused = exposureFusion([shoot(1), shoot(3)]);
    for (const v of fused.data) expect(v).toBeLessThanOrEqual(0.7 * 3 + 1e-6);
  });
});
