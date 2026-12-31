import { describe, expect, it } from 'vitest';

import {
  identityWarp,
  normalizeWarp,
  warpPoint,
  warpStyle,
  withWarp,
} from '../../../src/core/place/placement';
import {
  pulledWarp,
  putWarpPoint,
  regridWarp,
  warpOf,
  warpPlace,
} from '../../../src/core/place/warp-mesh';

/* A warp's mesh as a hand works on it (docs/build/items/S-31.md). */

const IMAGE = { width: 900, height: 600 };
const BOX = { x: 0.2, y: 0.3, width: 0.4, height: 0.3, rotation: 20 };

const off = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((n, i) => Math.abs(n - b[i])));

describe('a warp’s mesh by hand', () => {
  it('is told in the box as it was before the warp, however that grew', () => {
    const flag = warpStyle('flag', 60);
    const placed = withWarp(BOX, flag, IMAGE);
    const back = warpOf(placed);
    expect(off(back?.points ?? [], flag.points)).toBeLessThan(2e-4);
    // And how it was made stays with it, to be made again another way.
    expect(back?.made).toEqual({ style: 'flag', bend: 60 });
    const again = withWarp(placed, warpStyle('flag', 20), IMAGE);
    const straight = withWarp(BOX, warpStyle('flag', 20), IMAGE);
    expect(again.x).toBeCloseTo(straight.x, 3);
    expect(again.warp?.made?.bend).toBe(20);
  });

  it('a place between its points goes all the way, and what is far from it hardly', () => {
    const flat = identityWarp(4, 4);
    for (const at of [
      { s: 0.5, t: 0.5 },
      { s: 0.1, t: 0.83 },
      { s: 0, t: 1 },
    ]) {
      const pulled = pulledWarp(flat, at, { x: 0.1, y: -0.05 });
      const [u, v] = warpPoint(pulled, at.s, at.t);
      expect(u).toBeCloseTo(at.s + 0.1, 9);
      expect(v).toBeCloseTo(at.t - 0.05, 9);
    }
    const pulled = pulledWarp(flat, { s: 0.1, t: 0.1 }, { x: 0.1, y: 0.1 });
    const far = warpPoint(pulled, 1, 1);
    expect(Math.hypot(far[0] - 1, far[1] - 1)).toBeLessThan(0.01);
  });

  it('a point moved by hand is where it is put, and it is no ready-made warp any more', () => {
    const arc = warpStyle('arc', 50);
    const moved = putWarpPoint(arc, 12, { x: 0.6, y: 0.4 });
    expect(warpPoint(moved, 0.5, 0.5).map((n) => Math.round(n * 1e6))).toEqual([
      600000, 400000,
    ]);
    expect(moved.made).toBeUndefined();
    expect(pulledWarp(arc, { s: 0, t: 0 }, { x: 0, y: 0 }).made).toBe(
      undefined,
    );
  });

  it('another grid keeps the bend', () => {
    const wave = warpStyle('arch', 40);
    const finer = regridWarp(wave, 9, 9);
    for (const [s, t] of [
      [0.3, 0.7],
      [0.5, 0.1],
      [0.9, 0.95],
    ]) {
      expect(off(warpPoint(finer, s, t), warpPoint(wave, s, t))).toBeLessThan(
        0.01,
      );
    }
    expect(regridWarp(null, 3, 4)).toEqual(identityWarp(3, 4));
  });

  it('knows which place of the picture is under the hand, and where there is none', () => {
    const mesh = warpStyle('bulge', 60);
    for (const [s, t] of [
      [0.2, 0.3],
      [0.75, 0.9],
      [0.5, 0.02],
    ]) {
      const [x, y] = warpPoint(mesh, s, t);
      const place = warpPlace(mesh, x, y);
      expect(place?.s).toBeCloseTo(s, 4);
      expect(place?.t).toBeCloseTo(t, 4);
    }
    expect(warpPlace(mesh, 1.6, 0.5)).toBeNull();
  });

  it('keeps how it was made only when that says a warp there is', () => {
    const mesh = warpStyle('arc', 30);
    expect(
      normalizeWarp({ ...mesh, made: { style: 'spin', bend: 3 } })?.made,
    ).toBeUndefined();
    expect(
      normalizeWarp({
        ...mesh,
        made: { style: 'arc', bend: 900, horizontal: 5, axis: 'vertical' },
      })?.made,
    ).toEqual({ style: 'arc', bend: 100, horizontal: 5, axis: 'vertical' });
  });
});
