import { describe, expect, test } from 'vitest';

import { type Lifted, qualityOf } from '../src/check/quality';

/*
 * Noise is not a halo, nor a pattern a seam (docs/build/items/A-10.md): a
 * halo and a seam run along their edge, and are found through any grain.
 */

const W = 384;
const H = 256;
type Color = readonly number[];

/** Numbers as if by chance, 0–1, the same for the same place. */
const chance = (x: number, y: number, seed: number) => {
  let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ seed;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
};

/** As `chance`, in grains of 1.5 px, smoothly from one to the next. */
const grains = (x: number, y: number, seed: number) => {
  const [u, v] = [x / 1.5, y / 1.5];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [s, t] = [u - i, v - j];
  const at = (dx: number, dy: number) => chance(i + dx, j + dy, seed);
  return (
    (at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - t) +
    (at(0, 1) * (1 - s) + at(1, 1) * s) * t
  );
};

/** A picture painted by its places, with the grain layer over it. */
function picture(
  color: (x: number, y: number) => Color,
  grain = 0,
  colored = false,
) {
  const data = new Uint8ClampedArray(W * H * 4);
  const by = (grain / 100) * 0.6;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const own = color(x, y).map((c, k) => {
        const base = c / 255;
        const noise = by ? grains(x, y, colored ? k + 5 : 5) : 0;
        const over =
          base < 0.5 ? 2 * base * noise : 1 - 2 * (1 - base) * (1 - noise);
        return (base * (1 - by) + over * by) * 255;
      });
      data.set([...own, 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

const mix = (a: Color, b: Color, t: number) =>
  a.map((c, i) => c + (b[i] - c) * t);
const clamp = (t: number) => Math.min(1, Math.max(0, t));

/** Where a sky ends, as hills do; and how much of a pixel is sky, `up` px short of it. */
const hills = (x: number) => 110 + 26 * Math.sin(x / 40) + 9 * Math.sin(x / 13);
const skyAt = (x: number, y: number, up = 0) =>
  clamp((hills(x) - up - y) / 1.6 + 0.5);

const OLD: Color = [190, 215, 245];
const NEW: Color = [80, 70, 130];
/** Land with rocks and grass of its own: edges every way. */
const land = (x: number, y: number) =>
  mix(
    [58, 62, 40],
    [116, 104, 78],
    clamp(chance(x >> 2, y >> 2, 3) * 0.6 + grains(x, y, 9) * 0.4),
  );

const photo = picture((x, y) => mix(land(x, y), OLD, skyAt(x, y)));
const newSky = (x: number, y: number) => mix(land(x, y), NEW, skyAt(x, y));
/** A new sky that ends short of the hills all along: the old one's rim. */
const rimmed = (x: number, y: number) =>
  mix(mix(land(x, y), OLD, skyAt(x, y)), NEW, skyAt(x, y, 4));
/** A new sky that fades into the old one half way down. */
const short = (x: number, y: number) =>
  mix(land(x, y), mix(OLD, NEW, clamp((42 - y) / 30 + 0.5)), skyAt(x, y));

const GRAINS = [0, 20, 40, 60, 80, 100].flatMap(
  (amount) =>
    [
      [amount, false],
      [amount, true],
    ] as const,
);

describe('through grain', () => {
  test.each(GRAINS)(
    '%i, in color %s: neither a halo nor a seam where there is none',
    (amount, colored) => {
      for (const drawn of [
        (x: number, y: number) => mix(land(x, y), OLD, skyAt(x, y)),
        newSky,
      ]) {
        const { halo, seam } = qualityOf(
          picture(drawn, amount, colored),
          photo,
        );
        expect(halo).toEqual([]);
        expect(seam).toEqual([]);
      }
    },
  );

  test.each(GRAINS)(
    '%i, in color %s: a halo and a seam that are there',
    (amount, colored) => {
      const { halo } = qualityOf(picture(rimmed, amount, colored), photo);
      // All along the hills.
      const [from, to] = [
        Math.min(...halo.map(({ area }) => area.x)),
        Math.max(...halo.map(({ area }) => area.x + area.width)),
      ];
      expect(from).toBeLessThan(0.2);
      expect(to).toBeGreaterThan(0.8);
      const { seam } = qualityOf(picture(short, amount, colored), photo);
      expect(seam).toHaveLength(1);
      expect(seam[0].area.width).toBeGreaterThan(0.9);
      expect(seam[0].area.y).toBeLessThan(42 / H);
    },
  );

  test.each([3, 5, 9, 16, 30])(
    'a check of %i px put on the photo has edges of its own',
    (side) => {
      const checked = (x: number, y: number): Color =>
        Math.hypot((x - 190) / 60, (y - 130) / 100) < 1
          ? (Math.floor(x / side) + Math.floor(y / side)) % 2
            ? [240, 220, 190]
            : [200, 60, 40]
          : mix(land(x, y), OLD, skyAt(x, y));
      const { halo, seam } = qualityOf(picture(checked), photo);
      expect(halo).toEqual([]);
      expect(seam).toEqual([]);
    },
  );

  test('what was moved, under grain, brought nothing of behind it along', () => {
    // A ball on a sky, moved to the right, its place filled with the sky.
    const ball = (cx: number) => (x: number, y: number) =>
      mix(OLD, [150, 50, 40], clamp(30.5 - Math.hypot(x - cx, y - 120)));
    const was = picture(ball(100));
    const from = Int32Array.from({ length: W * H }, (_, p) => {
      const x = p % W;
      const y = (p - x) / W;
      return Math.hypot(x - 260, y - 120) < 31 ? p - 160 : -1;
    });
    const lifted: Lifted = {
      photo: was,
      from,
      ways: [{ byX: 160 / H, byY: 0, scaleX: 100, scaleY: 100, turn: 0 }],
      by: new Uint16Array(W * H),
    };
    const there = picture(ball(260));
    for (const amount of [0, 40, 100]) {
      const now = picture(ball(260), amount);
      expect(qualityOf(now, there, lifted).halo, `${amount}`).toEqual([]);
    }
  });
});
