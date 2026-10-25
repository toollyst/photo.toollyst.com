import { describe, expect, it } from 'vitest';

import {
  fixRedEye,
  fixRedEyeIn,
  redEyeReadBox,
  SPOT_LEAST,
} from '../../src/retouch/red-eye';

describe('red eye on a part of the area', () => {
  /** Levels (floats) of noisy skin with red pupils of `sizes` px at `at`, a red scarf below. */
  function photo(
    width: number,
    height: number,
    pupils: [number, number, number][],
  ) {
    const data = new Float32Array(width * height * 4);
    let seed = 3;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const n = ((seed % 1000) / 1000 - 0.5) * 6;
        let rgb = [220 + n, 170 + n, 140 + n];
        for (const [cx, cy, r] of pupils) {
          const d = Math.hypot(x - cx, y - cy);
          if (d < r) rgb = [190 + n * 3, 35 + n, 40 + n];
          if (d < r / 4) rgb = [250, 250, 250];
        }
        if (y > height * 0.9) rgb = [205 + n, 25, 30];
        data.set([...rgb, 255], (y * width + x) * 4);
      }
    }
    return data;
  }

  /** The box of pixels that could be a spot, as the GPU looks for them (a little wider than the CPU's test). */
  function spotsOf(
    data: Float32Array,
    width: number,
    bounds: { x: number; y: number; width: number; height: number },
  ) {
    let box: { x: number; y: number; width: number; height: number } | null =
      null;
    for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
      for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
        const p = (y * width + x) * 4;
        const [r, g, b] = [data[p], data[p + 1], data[p + 2]];
        const rest = (g + b) / 2;
        if (r < SPOT_LEAST.red - 0.01 || r < rest * SPOT_LEAST.over - 0.01)
          continue;
        if ((r - rest) / Math.max(1, r) < SPOT_LEAST.grow * 0.6 - 1e-3)
          continue;
        const right = Math.max(box ? box.x + box.width : 0, x + 1);
        const bottom = Math.max(box ? box.y + box.height : 0, y + 1);
        const left = Math.min(box?.x ?? x, x);
        const top = Math.min(box?.y ?? y, y);
        box = { x: left, y: top, width: right - left, height: bottom - top };
      }
    }
    return box;
  }

  it('finds and changes the same pixels as on the whole area', () => {
    const [width, height] = [420, 300];
    for (const pupils of [
      [
        [120, 110, 7],
        [200, 112, 7],
      ],
      // At the area's edge, and a pupil as wide as one may be.
      [
        [22, 40, 6],
        [300, 150, 16],
      ],
    ] as [number, number, number][][]) {
      const source = photo(width, height, pupils);
      const bounds = { x: 15, y: 20, width: 380, height: 240 };
      const settings = { pupil: 100, darken: 70 };
      const whole = Float32Array.from(source);
      const found = fixRedEyeIn(whole, width, bounds, height, settings);
      expect(found).toBe(pupils.length);
      const spots = spotsOf(source, width, bounds);
      if (!spots) throw new Error('no spots');
      const box = redEyeReadBox(bounds, spots, height);
      expect(box.width * box.height).toBeLessThan(bounds.width * bounds.height);
      const part = new Float32Array(box.width * box.height * 4);
      for (let y = 0; y < box.height; y++) {
        const from = ((box.y + y) * width + box.x) * 4;
        part.set(
          source.subarray(from, from + box.width * 4),
          y * box.width * 4,
        );
      }
      expect(
        fixRedEyeIn(
          part,
          box.width,
          { x: 0, y: 0, width: box.width, height: box.height },
          height,
          settings,
        ),
      ).toBe(found);
      // Put back, it is the whole area's fix to the bit.
      const put = Float32Array.from(source);
      for (let y = 0; y < box.height; y++) {
        const to = ((box.y + y) * width + box.x) * 4;
        put.set(part.subarray(y * box.width * 4, (y + 1) * box.width * 4), to);
      }
      let apart = 0;
      let changed = 0;
      for (let i = 0; i < put.length; i++) {
        if (put[i] !== whole[i]) apart++;
        if (whole[i] !== source[i]) changed++;
      }
      expect(changed).toBeGreaterThan(100);
      expect(apart).toBe(0);
    }
  });
});

const S = 80;

/** Skin with two red pupils, each with a white glint, and a red scarf below. */
function face() {
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let rgb = [220, 170, 140];
      for (const cx of [25, 55]) {
        const d = Math.hypot(x - cx, y - 30);
        if (d < 5) rgb = [200, 30, 35];
        if (d < 1.2) rgb = [255, 255, 255];
      }
      if (y > 65) rgb = [210, 20, 30];
      data.set([...rgb, 255], (y * S + x) * 4);
    }
  }
  return data;
}

const at = (data: Uint8ClampedArray, x: number, y: number) =>
  Array.from(data.slice((y * S + x) * 4, (y * S + x) * 4 + 3));

describe('red eye', () => {
  it('darkens red pupils, keeps the glint, and leaves red outside the area', () => {
    const data = face();
    const found = fixRedEye(
      data,
      S,
      S,
      { x: 10, y: 15, width: 60, height: 30 },
      { pupil: 50, darken: 50 },
    );
    expect(found).toBe(2);
    const [r, g, b] = at(data, 23, 31);
    expect(r).toBeLessThan(60);
    expect(Math.abs(r - (g + b) / 2)).toBeLessThan(15);
    expect(at(data, 25, 30)).toEqual([255, 255, 255]);
    expect(at(data, 40, 30)).toEqual([220, 170, 140]);
    expect(at(data, 40, 70)).toEqual([210, 20, 30]);
  });

  it('leaves a big red patch, which is no pupil', () => {
    const data = face();
    // The whole picture: the scarf is wide and flat, not round.
    expect(
      fixRedEye(
        data,
        S,
        S,
        { x: 0, y: 0, width: S, height: S },
        { pupil: 50, darken: 50 },
      ),
    ).toBe(2);
    expect(at(data, 40, 75)).toEqual([210, 20, 30]);
  });

  it('fills a pet’s green eye-shine dark, a catchlight put back', () => {
    // Brown fur, two green shines, a white blaze too big to be a pupil.
    const data = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let rgb = [120, 80, 50];
        for (const cx of [25, 55]) {
          if (Math.hypot(x - cx, y - 30) < 5) rgb = [140, 255, 160];
        }
        if (y > 60) rgb = [245, 245, 240];
        data.set([...rgb, 255], (y * S + x) * 4);
      }
    }
    const found = fixRedEye(
      data,
      S,
      S,
      { x: 0, y: 0, width: S, height: S },
      { pupil: 50, darken: 80, kind: 'pet', catchlight: true },
    );
    expect(found).toBe(2);
    // Dark where it shone, the fur and the blaze as they were.
    const [r, g, b] = at(data, 27, 31);
    expect(Math.max(r, g, b)).toBeLessThan(30);
    expect(at(data, 40, 30)).toEqual([120, 80, 50]);
    expect(at(data, 40, 70)).toEqual([245, 245, 240]);
    // The catchlight, high on the pupil's left.
    expect(Math.min(...at(data, 23, 28))).toBeGreaterThan(150);
  });

  it('takes a dull red pupil for no pet’s shine', () => {
    const data = face();
    const before = at(data, 23, 31);
    fixRedEye(
      data,
      S,
      S,
      { x: 10, y: 15, width: 60, height: 30 },
      { pupil: 50, darken: 50, kind: 'pet' },
    );
    // A dull red is no shine: a person's eye wants the red fix.
    expect(at(data, 23, 31)).toEqual(before);
  });
});
