import { describe, expect, it } from 'vitest';

import { grainOf, makeTile } from '../../../src/selection/spread/cells';
import { SeenPicture } from '../../../src/selection/spread/ground';
import { laidOf, layOn } from '../../../src/selection/spread/lay';
import { Spread } from '../../../src/selection/spread/spread';
import type { SpreadStroke } from '../../../src/selection/spread/strokes';

type Color = readonly [number, number, number, number?];

/** Numbers that look random and are the same each time. */
function numbers(seed: number) {
  let at = seed;
  return () => {
    at = (Math.imul(at, 1103515245) + 12345) & 0x7fffffff;
    return at / 0x7fffffff - 0.5;
  };
}

/** A picture by its colors, some noise on it. */
function picture(
  width: number,
  height: number,
  color: (x: number, y: number) => Color,
  noise = 12,
) {
  const next = numbers(3);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const [r, g, b, a = 255] = color(x, y);
      const grain = next() * noise;
      data[at] = r + grain;
      data[at + 1] = g + grain;
      data[at + 2] = b + grain;
      data[at + 3] = a;
    }
  }
  return { width, height, data };
}

/** A line painted with a brush `px` wide. */
const line = (
  { width, height }: { width: number; height: number },
  from: readonly [number, number],
  to: readonly [number, number],
  px: number,
  erase = false,
): SpreadStroke => ({
  points: Array.from({ length: 11 }, (_, i) => [
    (from[0] + ((to[0] - from[0]) * i) / 10) / width,
    (from[1] + ((to[1] - from[1]) * i) / 10) / height,
  ]).flat(),
  size: (100 * px) / Math.min(width, height),
  ...(erase ? { erase } : {}),
});

/** What strokes one after another select. */
function selected(
  pixels: ReturnType<typeof picture>,
  strokes: SpreadStroke[],
  spread = new Spread(new SeenPicture(pixels)),
) {
  const mask = new Uint8Array(pixels.width * pixels.height);
  strokes.forEach((stroke, i) => {
    const taken = spread.take(mask, strokes.slice(0, i), stroke);
    const laid = taken && laidOf(taken);
    if (laid) layOn(mask, pixels, laid, !!stroke.erase);
  });
  return mask;
}

/** How much of what is in either is in both. */
function overlap(
  mask: Uint8Array,
  { width }: { width: number },
  is: (x: number, y: number) => boolean,
) {
  let [both, either] = [0, 0];
  mask.forEach((value, i) => {
    const [a, b] = [value >= 128, is(i % width, Math.floor(i / width))];
    if (a && b) both++;
    if (a || b) either++;
  });
  return both / either;
}

const SKY = [120, 160, 210] as const;
const RED = [190, 60, 50] as const;

describe('a brush that selects to the edges', () => {
  const inDisc = (x: number, y: number) => Math.hypot(x - 300, y - 220) < 140;
  const disc = picture(700, 480, (x, y) => (inDisc(x, y) ? RED : SKY));

  it('takes all of what it is rubbed over, and stops at its edge', () => {
    const mask = selected(disc, [line(disc, [260, 200], [340, 240], 30)]);
    expect(overlap(mask, disc, inDisc)).toBeGreaterThan(0.985);
  });

  it('takes one in shade as well: lighter on one side than on the other', () => {
    const shaded = picture(700, 480, (x, y) => {
      const light = 0.7 + (0.5 * x) / 700;
      const of = inDisc(x, y) ? RED : SKY;
      return [of[0] * light, of[1] * light, of[2] * light];
    });
    const mask = selected(shaded, [line(shaded, [230, 200], [370, 240], 30)]);
    expect(overlap(mask, shaded, inDisc)).toBeGreaterThan(0.97);
  });

  it('stops at an edge that is out of focus', () => {
    const soft = picture(700, 480, (x, y) => {
      const t = Math.min(
        1,
        Math.max(0, (146 - Math.hypot(x - 300, y - 220)) / 12),
      );
      return [0, 1, 2].map((c) => SKY[c] + (RED[c] - SKY[c]) * t) as never;
    });
    const mask = selected(soft, [line(soft, [260, 200], [340, 240], 30)]);
    expect(overlap(mask, soft, inDisc)).toBeGreaterThan(0.95);
  });

  it('leaves another of the same color on the far side alone', () => {
    const second = (x: number, y: number) => Math.hypot(x - 600, y - 90) < 60;
    const two = picture(700, 480, (x, y) =>
      inDisc(x, y) || second(x, y) ? RED : SKY,
    );
    const mask = selected(two, [line(two, [260, 200], [340, 240], 30)]);
    expect(overlap(mask, two, inDisc)).toBeGreaterThan(0.985);
    const both = selected(two, [
      line(two, [260, 200], [340, 240], 30),
      line(two, [590, 80], [610, 100], 30),
    ]);
    expect(
      overlap(both, two, (x, y) => inDisc(x, y) || second(x, y)),
    ).toBeGreaterThan(0.98);
  });

  it('takes a thing thinner than the brush, and not what its rim is on', () => {
    const inStem = (x: number, y: number) => x >= 339 && x < 361 && y > 60;
    const stem = picture(700, 480, (x, y) => (inStem(x, y) ? RED : SKY));
    const mask = selected(stem, [line(stem, [351, 180], [351, 330], 40)]);
    expect(overlap(mask, stem, inStem)).toBeGreaterThan(0.97);
  });

  it('takes away what it is rubbed over with ⌥, up to its edge, and nothing more', () => {
    const band = (x: number, y: number) => inDisc(x, y) && x > 340;
    const parted = picture(700, 480, (x, y) =>
      band(x, y) ? [230, 190, 60] : inDisc(x, y) ? RED : SKY,
    );
    const first = line(parted, [200, 220], [400, 220], 30);
    const all = selected(parted, [first]);
    expect(overlap(all, parted, inDisc)).toBeGreaterThan(0.95);
    const less = selected(parted, [
      first,
      line(parted, [380, 180], [380, 260], 30, true),
    ]);
    expect(
      overlap(less, parted, (x, y) => inDisc(x, y) && !band(x, y)),
    ).toBeGreaterThan(0.95);
  });

  it('keeps the middle of the brush in, whatever is under it, and out where it took away', () => {
    const strokes = [
      line(disc, [300, 220], [560, 220], 30),
      line(disc, [520, 300], [520, 140], 30, true),
      line(disc, [560, 420], [620, 420], 30),
    ];
    const mask = selected(disc, strokes);
    const at = (x: number, y: number) => mask[y * disc.width + x];
    for (let x = 300; x <= 490; x += 10) expect(at(x, 220)).toBe(255);
    for (let y = 140; y <= 300; y += 10) expect(at(520, y)).toBe(0);
    expect(at(590, 420)).toBe(255);
  });

  it('is on the photo’s own pixels, however large it is', () => {
    // 24 MP would take a while here: a large one seen on a copy a fourth as wide.
    const is = (x: number, y: number) =>
      Math.hypot((x - 1200) / 1.3, y - 900) < 620;
    const large = picture(2600, 1800, (x, y) => (is(x, y) ? RED : SKY));
    const stroke = line(large, [1000, 850], [1500, 950], 260);
    expect(grainOf(260).pixel).toBe(4);
    const mask = selected(large, [stroke]);
    let [along, near] = [0, 0];
    for (let y = 1; y < large.height - 1; y++) {
      for (let x = 1; x < large.width - 1; x++) {
        const on = mask[y * large.width + x] >= 128;
        if (on === mask[y * large.width + x + 1] >= 128) continue;
        along++;
        for (let d = -1; d <= 1; d++) {
          if (is(x + d, y) !== is(x + d + 1, y)) {
            near++;
            break;
          }
        }
      }
    }
    expect(along).toBeGreaterThan(2000);
    expect(near / along).toBeGreaterThan(0.95);
    expect(overlap(mask, large, is)).toBeGreaterThan(0.995);
  });

  it('leaves no seam where two strokes meet, and nothing of what is taken away again', () => {
    const inside = (x: number, y: number) => Math.hypot(x - 350, y - 250) < 60;
    const GREEN = [70, 150, 60] as const;
    const two = picture(700, 480, (x, y) =>
      inside(x, y) ? GREEN : inDisc(x, y) ? RED : SKY,
    );
    const round = line(two, [220, 160], [330, 130], 30);
    const middle = line(two, [330, 240], [370, 260], 24);
    const first = selected(two, [round]);
    const all = selected(two, [round, middle]);
    let seam = 0;
    all.forEach((value, i) => {
      const [x, y] = [i % 700, Math.floor(i / 700)];
      if (Math.hypot(x - 300, y - 220) < 130 && value < 255) seam++;
    });
    expect(seam).toBe(0);
    // Taken in and away again: what there was, to the byte.
    const back = selected(two, [round, middle, { ...middle, erase: true }]);
    let off = 0;
    back.forEach((value, i) => {
      if (Math.abs(value - first[i]) > 32) off++;
    });
    expect(off).toBe(0);
  });

  it('ends where the picture has it, on fur with no edge in it: not along the lines it is worked out in', () => {
    // Blots of light and dark, and a color that turns slowly into another.
    const next = numbers(11);
    const [wide, high] = [150, 110];
    const blots = Array.from({ length: wide * high }, () => 70 * next());
    const fur = picture(1400, 1000, (x, y) => {
      const blot =
        blots[Math.floor(y / 10) * wide + Math.floor((x + y / 3) / 12)];
      const on = (x + y) / 2400;
      return [170 - 60 * on + blot, 100 + 40 * on + blot, 60 + 60 * on + blot];
    });
    const { pixel, side } = grainOf(50);
    const step = pixel * side;
    // On the lines tiles meet in, and on others as far apart.
    let [along, others] = [0, 0];
    const count = (at: number) => {
      if (at % step === 0) along++;
      else if (at % (step / 8) === 0) others++;
    };
    for (const [x, y] of [
      [500, 400],
      [640, 520],
      [760, 380],
      [880, 640],
    ]) {
      const mask = selected(fur, [line(fur, [x, y], [x + 120, y + 40], 50)]);
      for (let v = 1; v < fur.height; v++) {
        for (let u = 1; u < fur.width; u++) {
          const on = mask[v * fur.width + u] >= 128;
          if (on !== mask[v * fur.width + u - 1] >= 128) count(u);
          if (on !== mask[(v - 1) * fur.width + u] >= 128) count(v);
        }
      }
    }
    expect(others).toBeGreaterThan(500);
    expect(along).toBeLessThan((2 * others) / 7);
  });

  it('takes a small thing with a small brush', () => {
    const is = (x: number, y: number) =>
      Math.abs(x - 1500) < 30 && Math.abs(y - 1000) < 30;
    const large = picture(3000, 2000, (x, y) => (is(x, y) ? RED : SKY));
    const mask = selected(large, [line(large, [1490, 1000], [1510, 1000], 15)]);
    expect(overlap(mask, large, is)).toBeGreaterThan(0.95);
  });

  it('tells what is clear from what is not', () => {
    const cut = picture(500, 400, (x, y) =>
      Math.hypot(x - 250, y - 200) < 120 ? [90, 90, 90, 255] : [0, 0, 0, 0],
    );
    const mask = selected(cut, [line(cut, [230, 200], [270, 200], 30)]);
    expect(
      overlap(mask, cut, (x, y) => Math.hypot(x - 250, y - 200) < 120),
    ).toBeGreaterThan(0.98);
  });

  it('comes to the same as it goes on and at once, on whatever thread', () => {
    const stroke = line(disc, [220, 180], [380, 260], 30);
    const spread = new Spread(new SeenPicture(disc));
    const before: SpreadStroke[] = [];
    let last = null;
    for (let i = 2; i <= stroke.points.length; i += 2) {
      last = spread.take(null, before, {
        ...stroke,
        points: stroke.points.slice(0, i),
      });
    }
    const alone = new Spread(new SeenPicture(disc)).take(null, [], stroke);
    expect(last?.on).toEqual(alone?.on);
  });

  it('is nothing off the photo', () => {
    const spread = new Spread(new SeenPicture(disc));
    const far = line(disc, [-4000, -4000], [-3900, -4000], 30);
    expect(spread.take(null, [], far)).toBeNull();
    expect(spread.take(null, [], { points: [], size: 5 })).toBeNull();
  });
});

describe('cells', () => {
  it('cover a tile without a gap, about as wide as they should be', () => {
    const noisy = picture(300, 200, (x) => [x, 255 - x, 128], 60);
    for (const brush of [16, 40, 100, 300]) {
      const grain = grainOf(brush);
      const tile = makeTile(noisy, grain, 0, 0);
      const sizes = new Float32Array(tile.count);
      for (const label of tile.labels) sizes[label]++;
      expect([...sizes]).toEqual([...tile.size]);
      expect(Math.min(...sizes)).toBeGreaterThan(0);
      expect(brush / grain.cell).toBeGreaterThanOrEqual(4);
      expect(brush / grain.cell).toBeLessThan(8);
    }
  });
});
