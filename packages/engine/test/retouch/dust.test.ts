import { describe, expect, it } from 'vitest';

import { type DustSpeck, dustAt, findDust } from '../../src/retouch/dust';

const encode = (v: number) =>
  v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

const seeded = (seed: number) => {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 2 ** 32;
  };
};

type Rgb = [number, number, number];
const W = 1536;
const H = 1024;

/** A picture of linear light, grain on it. */
function picture(of: (x: number, y: number) => Rgb, grain = 0.02) {
  const data = new Uint8ClampedArray(W * H * 4);
  const any = seeded(3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const at = (y * W + x) * 4;
      const c = of(x, y);
      for (let i = 0; i < 3; i++) {
        data[at + i] =
          255 * encode(c[i] * (1 + grain * (any() + any() - 1))) + any() - 0.5;
      }
      data[at + 3] = 255;
    }
  }
  return { width: W, height: H, data };
}

/** A sky: bluer and darker up, soft clouds in it. */
const sky = (x: number, y: number): Rgb => {
  const v = y / H;
  const cloud =
    0.06 * Math.sin(x / 190 + 2 * Math.sin(y / 150)) * Math.sin(y / 120 + 1);
  return [
    0.25 + 0.3 * v + cloud,
    0.38 + 0.25 * v + cloud,
    0.7 + 0.1 * v + cloud,
  ];
};

type Speck = { x: number; y: number; r: number; takes: number };
/** Twenty specks, 3–16 % of the light, 3–22 px of half width. */
const SPECKS: Speck[] = (() => {
  const any = seeded(11);
  return Array.from({ length: 20 }, (_, i) => ({
    x: 90 + ((i % 5) + 0.3 + 0.4 * any()) * 270,
    y: 70 + (Math.floor(i / 5) + 0.3 + 0.4 * any()) * 215,
    r: 3 + 19 * any() ** 2,
    takes: 0.03 + 0.13 * any(),
  }));
})();

const dusty =
  (of: (x: number, y: number) => Rgb) =>
  (x: number, y: number): Rgb => {
    let k = 1;
    for (const speck of SPECKS) {
      const d = Math.hypot(x - speck.x, y - speck.y) / speck.r;
      // A shadow with a soft edge, as an aperture casts it.
      if (d < 2) k *= 1 - speck.takes / (1 + Math.exp((d - 1) * 6));
    }
    return of(x, y).map((v) => v * k) as Rgb;
  };

const isAt = (found: DustSpeck, { x, y, r }: Speck) =>
  Math.hypot(found.x * W - x, found.y * H - y) < Math.max(4, r * 0.6);

describe('dust on the sensor', () => {
  it('is found in a sky, nearly all of it, and nothing else', () => {
    const found = dustAt(findDust(picture(dusty(sky))), 50);
    const hit = SPECKS.filter((speck) =>
      found.some((each) => isAt(each, speck)),
    );
    expect(hit.length).toBeGreaterThanOrEqual(18);
    expect(
      found.filter((each) => !SPECKS.some((speck) => isAt(each, speck))),
    ).toEqual([]);
    // As wide as it is, and as dark.
    for (const speck of hit.filter(({ r }) => r > 6)) {
      const its = found.find((each) => isAt(each, speck));
      expect((its as DustSpeck).size * H).toBeGreaterThan(speck.r * 1.5);
      expect((its as DustSpeck).size * H).toBeLessThan(speck.r * 3.5);
      expect((its as DustSpeck).takes).toBeGreaterThan(speck.takes * 0.5);
      expect((its as DustSpeck).takes).toBeLessThan(speck.takes * 1.4);
    }
  });

  it('a sky without any has none, clouds and all', () => {
    expect(dustAt(findDust(picture(sky)), 50)).toEqual([]);
  });

  it('birds, nails in a wall and a red balloon aren’t dust', () => {
    const wings = (x: number, y: number, bx: number, by: number, s: number) => {
      const [dx, dy] = [(x - bx) / s, (y - by) / s];
      return (
        Math.abs(dy + 0.5 - 0.6 * Math.abs(dx)) < 0.22 && Math.abs(dx) < 1.6
      );
    };
    const birds = (x: number, y: number): Rgb => {
      for (let i = 0; i < 12; i++) {
        if (wings(x, y, 120 + i * 110, 200 + 60 * Math.sin(i * 2), 5 + i)) {
          return [0.04, 0.045, 0.05];
        }
      }
      return sky(x, y);
    };
    expect(dustAt(findDust(picture(birds)), 50).length).toBeLessThanOrEqual(2);

    const wall = (x: number, y: number): Rgb => {
      for (let i = 0; i < 10; i++) {
        const d = Math.hypot(x - 150 - i * 130, y - 300 - 40 * (i % 3));
        const r = 3 + i * 1.5;
        if (d < r + 1) {
          const k = Math.min(1, Math.max(0, r + 0.5 - d));
          return [0.5, 0.48, 0.44].map((v) => v * (1 - 0.5 * k)) as Rgb;
        }
      }
      const d = Math.hypot(x - 800, y - 800) / 20;
      const red = 1 / (1 + Math.exp((d - 1) * 6));
      return [0.5, 0.48 * (1 - 0.3 * red), 0.44 * (1 - 0.35 * red)];
    };
    expect(dustAt(findDust(picture(wall)), 50).length).toBeLessThanOrEqual(2);
  });

  it('fainter ones come as it is more sensitive', () => {
    const all = findDust(picture(dusty(sky)));
    const counts = [0, 40, 80, 100].map((at) => dustAt(all, at).length);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts[0]).toBeLessThan(counts[2]);
  });
});
