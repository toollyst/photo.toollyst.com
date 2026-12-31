import { describe, expect, it } from 'vitest';

import { boxBlur } from '../../src/core/pixels/box-blur';
import {
  castShadow,
  edgeBlur,
  focusBlur,
  grainMoves,
  harmonize,
  harmonyGains,
  harmonyStats,
  lightWrap,
  matchFocus,
  matchGrain,
  noiseLevel,
  noiseOfSizes,
} from '../../src/filters/composite';

const W = 96;
const H = 96;

/** A seeded standard normal source. */
function normals(seed: number) {
  let state = seed >>> 0;
  const uniform = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () =>
    Math.sqrt(-2 * Math.log(Math.max(1e-9, uniform()))) *
    Math.cos(2 * Math.PI * uniform());
}

/** An opaque picture: a soft slope of gray plus white noise of σ `sigma`. */
function noisy(sigma: number, seed = 1) {
  const next = normals(seed);
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        data[i + c] = Math.round(90 + x * 0.5 + next() * sigma);
      }
      data[i + 3] = 255;
    }
  }
  return data;
}

const levels = (data: Uint8ClampedArray) =>
  [0, 1, 2].map((c) => noiseLevel(data, W, H, c));

describe('the noise in a picture', () => {
  it('reads a white noise’s σ, and none on a smooth slope', () => {
    for (const sigma of [3, 8, 15]) {
      for (const level of levels(noisy(sigma))) {
        expect(level).toBeGreaterThan(sigma * 0.85);
        expect(level).toBeLessThan(sigma * 1.15);
      }
    }
    expect(levels(noisy(0))).toEqual([0, 0, 0]);
  });
});

describe('grain matching', () => {
  it('adds grain to a cleaner subject up to the background’s', () => {
    const subject = noisy(1, 2);
    const result = matchGrain(subject, noisy(10, 3), W, H, {
      amount: 1,
      seed: 7,
    });
    expect(result.background[0]).toBeGreaterThan(8.5);
    for (const level of levels(subject)) {
      expect(level).toBeGreaterThan(8.5);
      expect(level).toBeLessThan(11.5);
    }
  });

  it('softens a noisier subject toward the background’s, and is the same each time', () => {
    const subject = noisy(12, 4);
    matchGrain(subject, noisy(6, 5), W, H, { amount: 1, seed: 7 });
    for (const level of levels(subject)) {
      expect(level).toBeGreaterThan(4.5);
      expect(level).toBeLessThan(7.5);
    }
    const again = noisy(1, 2);
    const twice = noisy(1, 2);
    matchGrain(again, noisy(10, 3), W, H, { amount: 1, seed: 7 });
    matchGrain(twice, noisy(10, 3), W, H, { amount: 1, seed: 7 });
    expect(again).toEqual(twice);
  });

  /** Coarse stone all over but for an even corner, and noise of `sigma` on it. */
  const stone = (sigma: number) => {
    const data = noisy(sigma, 5);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (x < 40 && y < 40) continue;
        const i = (y * W + x) * 4;
        const bump = ((x * 7 + y * 13) % 11) * 8 - 40;
        for (let c = 0; c < 3; c++) data[i + c] += bump;
      }
    }
    return data;
  };

  it('takes what a picture is of for no noise, and keeps it when it is softened', () => {
    for (let c = 0; c < 3; c++) {
      expect(noiseLevel(stone(3), W, H, c)).toBeLessThan(4.5);
    }
    const subject = stone(3);
    const before = subject.slice();
    matchGrain(subject, noisy(0, 1), W, H, { amount: 1, seed: 1 });
    // Its bumps are as high as they were.
    const spread = (data: Uint8ClampedArray) => {
      let sum = 0;
      for (let y = 50; y < H - 1; y++) {
        for (let x = 50; x < W - 1; x++) {
          const i = (y * W + x) * 4;
          sum += Math.abs(data[i] - data[i + 4]);
        }
      }
      return sum;
    };
    expect(spread(subject)).toBeGreaterThan(spread(before) * 0.85);
  });

  it('leaves a see-through pixel as it is', () => {
    const subject = noisy(1, 2);
    subject[3] = 0;
    const before = subject.slice(0, 4);
    matchGrain(subject, noisy(10, 3), W, H, { amount: 1, seed: 7 });
    expect(subject.slice(0, 4)).toEqual(before);
  });
});

describe('light wrap', () => {
  /** A black subject over the right half, a white background. */
  const scene = () => {
    const subject = new Uint8ClampedArray(W * H * 4);
    const background = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 0; y < H; y++) {
      for (let x = W / 2; x < W; x++) subject[(y * W + x) * 4 + 3] = 255;
    }
    return { subject, background };
  };
  const red = (data: Uint8ClampedArray, x: number) =>
    data[((H / 2) * W + x) * 4];

  it('lays the background’s light over the edge, most at it, none deep in', () => {
    const { subject, background } = scene();
    lightWrap(subject, background, W, H, {
      reach: 8,
      soften: 4,
      amount: 1,
      mode: 'screen',
    });
    const edge = red(subject, W / 2);
    const nearer = red(subject, W / 2 + 4);
    const deep = red(subject, W - 4);
    expect(edge).toBeGreaterThan(180);
    expect(nearer).toBeLessThan(edge);
    expect(nearer).toBeGreaterThan(0);
    expect(deep).toBe(0);
    // Its coverage as it was; the background's side untouched.
    expect(subject[((H / 2) * W + W / 2) * 4 + 3]).toBe(255);
    expect(subject[((H / 2) * W + 10) * 4 + 3]).toBe(0);
  });

  it('does nothing at no amount', () => {
    const { subject, background } = scene();
    const before = subject.slice();
    lightWrap(subject, background, W, H, {
      reach: 8,
      soften: 4,
      amount: 0,
      mode: 'normal',
    });
    expect(subject).toEqual(before);
  });
});

describe('a cast shadow', () => {
  /** A white post 16 px wide from y 20 to 80, on nothing. */
  const post = () => {
    const subject = new Uint8ClampedArray(W * H * 4);
    for (let y = 20; y <= 80; y++) {
      for (let x = 30; x < 46; x++)
        subject.set([255, 255, 255, 255], (y * W + x) * 4);
    }
    return subject;
  };
  const alphaAt = (data: Uint8ClampedArray, x: number, y: number) =>
    data[(y * W + x) * 4 + 3];
  const SHADOW = {
    angle: 45,
    length: 0.5,
    softness: 4,
    opacity: 0.8,
    fade: 0.5,
    color: [0, 0, 0] as const,
  };

  it('lays the silhouette from its foot along the angle, under it', () => {
    const subject = post();
    castShadow(subject, W, H, SHADOW);
    // 60 px tall, half as long along 45°: a point h px up lands
    // h × 0.35 px right and up, so 28 px up the shadow spans x 40–56 at
    // y 70 (the post hides it to 45), near its far end x 49–65 at y 61.
    expect(alphaAt(subject, 52, 70)).toBeGreaterThan(120);
    expect(alphaAt(subject, 58, 61)).toBeGreaterThan(20);
    expect(alphaAt(subject, 58, 61)).toBeLessThan(alphaAt(subject, 52, 70));
    // Not on the other side, nor below the foot.
    expect(alphaAt(subject, 20, 70)).toBe(0);
    expect(alphaAt(subject, 38, 90)).toBe(0);
    // The post as it was, the shadow in black.
    expect([
      ...subject.slice((50 * W + 38) * 4, (50 * W + 38) * 4 + 4),
    ]).toEqual([255, 255, 255, 255]);
    expect(subject[(70 * W + 52) * 4]).toBe(0);
  });

  it('falls toward the viewer below the foot, and is nothing level or at no opacity', () => {
    const toward = post();
    castShadow(toward, W, H, { ...SHADOW, angle: -90, length: 0.2 });
    expect(alphaAt(toward, 38, 86)).toBeGreaterThan(100);
    const level = post();
    castShadow(level, W, H, { ...SHADOW, angle: 0 });
    expect(level).toEqual(post());
    const none = post();
    castShadow(none, W, H, { ...SHADOW, opacity: 0 });
    expect(none).toEqual(post());
  });
});

describe('focus matching', () => {
  const S = 160;
  /** Upright stripes `period` px wide, blurred by `sigma`, opaque. */
  const stripes = (period: number, sigma: number) => {
    const data = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const shade = Math.floor(x / (period / 2)) % 2 ? 220 : 30;
        data.set([shade, shade, shade, 255], (y * S + x) * 4);
      }
    }
    boxBlur(data, S, S, sigma);
    return data;
  };
  /** Sharp stripes over a box from 32 to 128 px, nothing round it. */
  const pasted = (sigma = 0) => {
    const data = stripes(32, sigma);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        if (x < 32 || x >= 128 || y < 32 || y >= 128)
          data[(y * S + x) * 4 + 3] = 0;
      }
    }
    return data;
  };
  /** The blur inside the box only. */
  const blurInside = (data: Uint8ClampedArray) =>
    edgeBlur(data, S, S, (i, reach) => {
      const x = i % S;
      const y = Math.floor(i / S);
      return (
        x - reach >= 32 && x + reach < 128 && y - reach >= 32 && y + reach < 128
      );
    });

  it('reads how blurred a picture’s edges are', () => {
    expect(edgeBlur(stripes(32, 0), S, S)).toBeLessThan(1.3);
    for (const sigma of [2, 4]) {
      const read = edgeBlur(stripes(32, sigma), S, S) as number;
      expect(read).toBeGreaterThan(sigma * 0.8);
      expect(read).toBeLessThan(sigma * 1.25);
    }
    // A flat gray has no edges to read.
    expect(
      edgeBlur(new Uint8ClampedArray(S * S * 4).fill(128), S, S),
    ).toBeNull();
  });

  it('blurs a sharp subject as much as the background round it, its outline too', () => {
    const subject = pasted();
    const sigma = matchFocus(subject, stripes(32, 4), S, S, 1);
    expect(sigma).toBeGreaterThan(3);
    expect(sigma).toBeLessThan(5);
    const now = blurInside(subject) as number;
    expect(now).toBeGreaterThan(3.2);
    expect(now).toBeLessThan(5);
    // Its outline softened: part-covered just outside the box.
    const edge = subject[(80 * S + 129) * 4 + 3];
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(255);
  });

  /** Grain over it all, up to `levels` either way, each grain `size` px across. */
  const grainy = (data: Uint8ClampedArray, levels: number, size = 1) => {
    let seed = 7;
    const grain = Array.from({ length: S * S }, () => {
      seed = (seed * 48271) % 2147483647;
      return Math.round((seed / 2147483647) * 2 * levels - levels);
    });
    for (let i = 0; i < data.length; i += 4) {
      const x = Math.floor(((i / 4) % S) / size);
      const y = Math.floor(Math.floor(i / 4 / S) / size);
      for (let c = 0; c < 3; c++) data[i + c] += grain[y * S + x];
    }
    return data;
  };

  it('finds a grainy background as blurred as it is under its grain', () => {
    for (const [sigma, levels, size] of [
      [2, 20, 1],
      [4, 8, 1],
      [4, 20, 1],
      [4, 12, 2],
      [6, 12, 1],
    ] as const) {
      const found = matchFocus(
        pasted(),
        grainy(stripes(48, sigma), levels, size),
        S,
        S,
        1,
      );
      const of = `${sigma} under ${levels}, ${size} px`;
      expect(found, of).toBeGreaterThan(sigma * 0.7);
      expect(found, of).toBeLessThan(sigma * 1.3);
    }
    // Grain alone blurs nothing.
    expect(matchFocus(pasted(), grainy(stripes(48, 0), 12), S, S, 1)).toBe(0);
  });

  it('reads a large picture by tiles of it, the same and as fast', () => {
    const [w, h] = [2400, 1600];
    const bars = (sigma: number, solid: (x: number, y: number) => boolean) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const shade = Math.floor(x / 60) % 2 ? 200 : 60;
          data.set(
            [shade, shade, shade, solid(x, y) ? 255 : 0],
            (y * w + x) * 4,
          );
        }
      }
      boxBlur(data, w, h, sigma);
      return data;
    };
    const own = bars(0, (x, y) => x > 400 && x < 2000 && y > 200 && y < 1400);
    const found = focusBlur(
      own,
      bars(6, () => true),
      w,
      h,
      1,
    );
    expect(found).toBeGreaterThan(4.8);
    expect(found).toBeLessThan(7.5);
  });

  it('leaves a subject as soft as the background, or at no amount', () => {
    const soft = pasted(4);
    const before = soft.slice();
    expect(matchFocus(soft, stripes(32, 2), S, S, 1)).toBe(0);
    expect(soft).toEqual(before);
    const sharp = pasted();
    const kept = sharp.slice();
    expect(matchFocus(sharp, stripes(32, 4), S, S, 0)).toBe(0);
    expect(sharp).toEqual(kept);
  });
});

describe('harmonization', () => {
  /** Gray on the left half, nothing on the right. */
  const subject = () => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      if (i % W < W / 2) data.set([128, 128, 128, 255], i * 4);
    }
    return data;
  };
  /** Blue behind the subject, orange where it shows. */
  const background = () => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      data.set(i % W < W / 2 ? [0, 0, 255, 255] : [230, 140, 40, 255], i * 4);
    }
    return data;
  };
  const NONE = {
    strength: 0,
    brightness: 0,
    saturation: 0,
    cyanRed: 0,
    magentaGreen: 0,
    yellowBlue: 0,
  };

  it('moves what the layer holds toward the background it doesn’t cover', () => {
    const data = subject();
    const stats = harmonyStats(data, background(), W, H);
    harmonize(data, stats, { ...NONE, strength: 1 });
    const [r, g, b, a] = data.slice(0, 4);
    // Orange, as the background that shows; none of the blue behind it.
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b + 40);
    expect(a).toBe(255);
    // Where the layer holds nothing, nothing.
    expect(data[(W - 1) * 4 + 3]).toBe(0);
    // Halfway, between the two.
    const half = subject();
    harmonize(half, harmonyStats(half, background(), W, H), {
      ...NONE,
      strength: 0.5,
    });
    expect(half[0]).toBeGreaterThan(128);
    expect(half[0]).toBeLessThan(r);
  });

  it('leaves it as it is at none, and moves it by the sliders', () => {
    const data = subject();
    const stats = harmonyStats(data, background(), W, H);
    harmonize(data, stats, NONE);
    expect(Array.from(data.slice(0, 4))).toEqual([128, 128, 128, 255]);
    const lighter = subject();
    harmonize(lighter, stats, { ...NONE, brightness: 50 });
    expect(lighter[0]).toBeGreaterThan(150);
    const red = subject();
    harmonize(red, stats, { ...NONE, cyanRed: 50 });
    expect(red[0]).toBeGreaterThan(red[1] + 30);
    const blue = subject();
    harmonize(blue, stats, { ...NONE, yellowBlue: 50 });
    expect(blue[2]).toBeGreaterThan(blue[0] + 30);
  });
});

describe('on the GPU engine’s floats (levels)', () => {
  const floats = (data: Uint8ClampedArray) => Float32Array.from(data);
  /** The largest difference between bytes and floats. */
  const apart = (bytes: Uint8ClampedArray, levels: Float32Array) => {
    let most = 0;
    for (let i = 0; i < bytes.length; i++) {
      most = Math.max(most, Math.abs(bytes[i] - levels[i]));
    }
    return most;
  };

  it('reads the same noise from floats as from the bytes they hold', () => {
    for (const sigma of [0, 3, 12]) {
      const data = noisy(sigma, 9);
      for (let c = 0; c < 3; c++) {
        expect(noiseLevel(floats(data), W, H, c)).toBe(
          noiseLevel(data, W, H, c),
        );
      }
    }
  });

  it('takes a quarter of a few sizes, none from too few or where none was read', () => {
    const sizes = Float64Array.from({ length: 100 }, (_, i) => 99 - i);
    // The 25th smallest of 0–99.
    expect(noiseOfSizes(sizes, 10) * 6 * 0.318639).toBeCloseTo(24, 9);
    expect(noiseOfSizes(new Float64Array(63).fill(5), 9)).toBe(0);
    expect(noiseOfSizes(new Float64Array(6400).fill(-1), 80)).toBe(0);
  });

  it('says what grain matching does to each channel', () => {
    expect(grainMoves([2, 2, 2], [2, 2, 2], 1)).toEqual([null, null, null]);
    expect(grainMoves([1, 1, 1], [9, 9, 9], 0)).toEqual([null, null, null]);
    const [add, soften] = grainMoves([3, 10, 0], [5, 4, 0], 1);
    expect(add).toEqual({ add: 4 });
    expect(soften && 'soften' in soften && soften.soften).toBeGreaterThan(0);
  });

  it('matches grain as the bytes do, unrounded and past white', () => {
    const bytes = noisy(1, 2);
    const levels = floats(bytes);
    const background = noisy(10, 3);
    matchGrain(bytes, background, W, H, { amount: 1, seed: 7 });
    matchGrain(levels, floats(background), W, H, { amount: 1, seed: 7 });
    // Bytes round once (and clip none here: the slope stays in range).
    expect(apart(bytes, levels)).toBeLessThanOrEqual(0.5);
    // Grain on white goes past it.
    const white = new Float32Array(W * H * 4).fill(255);
    matchGrain(white, floats(background), W, H, { amount: 1, seed: 7 });
    expect(Math.max(...white)).toBeGreaterThan(265);
  });

  it('matches focus as the bytes do, unrounded', () => {
    const S = 160;
    const stripes = (sigma: number) => {
      const data = new Uint8ClampedArray(S * S * 4);
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const shade = Math.floor(x / 16) % 2 ? 220 : 30;
          data.set([shade, shade, shade, 255], (y * S + x) * 4);
        }
      }
      boxBlur(data, S, S, sigma);
      return data;
    };
    const bytes = stripes(0);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        if (x < 32 || x >= 128 || y < 32 || y >= 128) {
          bytes[(y * S + x) * 4 + 3] = 0;
        }
      }
    }
    const levels = floats(bytes);
    const background = stripes(4);
    const sigma = matchFocus(bytes, background, S, S, 1);
    expect(sigma).toBeGreaterThan(0);
    expect(matchFocus(levels, floats(background), S, S, 1)).toBe(sigma);
    let most = 0;
    for (let i = 0; i < bytes.length; i += 4) {
      // Colors where the bytes still show one.
      if (!bytes[i + 3]) continue;
      for (let c = 0; c < 4; c++) {
        most = Math.max(most, Math.abs(bytes[i + c] - levels[i + c]));
      }
    }
    expect(most).toBeLessThanOrEqual(0.5);
  });

  it('harmonizes as the bytes do, unrounded, and past white', () => {
    const subject = new Uint8ClampedArray(W * H * 4);
    const background = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      const left = i % W < W / 2;
      if (left) subject.set([110 + (i % 7) * 9, 128, 140, 255], i * 4);
      background.set(left ? [0, 0, 255, 255] : [230, 140, 40, 255], i * 4);
    }
    const levels = floats(subject);
    const settings = {
      strength: 0.6,
      brightness: 20,
      saturation: 15,
      cyanRed: 10,
      magentaGreen: -5,
      yellowBlue: 8,
    };
    harmonize(subject, harmonyStats(subject, background, W, H), settings);
    harmonize(levels, harmonyStats(levels, floats(background), W, H), settings);
    // The bytes round (reading a table) twice, after the match and after
    // the sliders, whose saturation enlarges the first rounding.
    expect(apart(subject, levels)).toBeLessThanOrEqual(2.5);
    const white = new Float32Array(W * H * 4).fill(255);
    harmonize(white, null, { ...settings, strength: 0, brightness: 50 });
    expect(white[0]).toBeGreaterThan(256);
  });
});

describe('harmonization by the light of a place', () => {
  const [W, H] = [60, 40];
  const NONE = {
    strength: 1,
    brightness: 0,
    saturation: 0,
    cyanRed: 0,
    magentaGreen: 0,
    yellowBlue: 0,
  };
  /** A box of one color over nothing, a tenth of it a highlight. */
  const thing = (rgb: number[], highlight: number[]) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 12; y < 28; y++) {
      for (let x = 20; x < 40; x++) {
        const own = y === 12 && x < 24 ? highlight : rgb;
        data.set([...own, 255], (y * W + x) * 4);
      }
    }
    return data;
  };
  const place = (rgb: number[]) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) data.set([...rgb, 255], i * 4);
    return data;
  };
  const lit = (subject: Uint8ClampedArray, there: number[]) => {
    const gains = harmonyGains(subject, place(there), W, H, 1);
    harmonize(subject, null, NONE, gains);
    return [...subject.slice((20 * W + 30) * 4, (20 * W + 30) * 4 + 3)];
  };

  it('leaves a dark thing dark where all round it is bright', () => {
    const bronze = thing([40, 34, 26], [200, 190, 170]);
    const [r] = lit(bronze, [225, 225, 225]);
    expect(r).toBeGreaterThan(40);
    expect(r).toBeLessThan(75);
  });

  it('darkens a bright thing in a dark place, and gives it the color of its light', () => {
    const [r, g, b] = lit(
      thing([200, 200, 200], [240, 240, 240]),
      [150, 100, 50],
    );
    expect(g).toBeLessThan(180);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });

  it('is as it was in the light it was taken in', () => {
    const [r, g, b] = lit(
      thing([120, 80, 60], [180, 180, 180]),
      [128, 128, 128],
    );
    const same = thing([120, 80, 60], [120, 80, 60]);
    expect(r / g).toBeCloseTo(120 / 80, 0);
    expect(g).toBeGreaterThan(b);
    expect(lit(same, [120, 80, 60])).toEqual([120, 80, 60]);
  });

  it('has nothing to say of a layer that is empty', () => {
    const empty = new Uint8ClampedArray(W * H * 4);
    expect(harmonyGains(empty, place([9, 9, 9]), W, H, 1)).toBeNull();
  });
});
