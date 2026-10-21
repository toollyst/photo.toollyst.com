import { describe, expect, it } from 'vitest';

import { boxBlur } from '../../src/core/box-blur';
import {
  castShadow,
  edgeBlur,
  harmonize,
  harmonyStats,
  lightWrap,
  matchFocus,
  matchGrain,
  noiseLevel,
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
