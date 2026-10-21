import { describe, expect, it } from 'vitest';

import {
  GALLERY_EFFECTS,
  type GalleryEffect,
  type GallerySettings,
  galleryEffect,
} from '../../src/filters/gallery';

const W = 48;
const H = 32;

/** A soft ramp across with a dark disc in it, half see-through on the right. */
function scene() {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inDisc = Math.hypot(x - 16, y - 16) < 8;
      const v = inDisc ? 30 : 60 + (x / W) * 180;
      data.set([v, v * 0.8, 255 - v, x < W - 4 ? 255 : 128], (y * W + x) * 4);
    }
  }
  return { data, width: W, height: H };
}

const SETTINGS: GallerySettings = {
  size: 3,
  detail: 5,
  strength: 50,
  angle: 45,
  foreground: [0, 0, 0],
  background: [255, 255, 255],
  texture: 'canvas',
  halftone: 'dot',
  grain: 'regular',
};

const ALL = Object.values(GALLERY_EFFECTS).flat() as GalleryEffect[];
const at = (data: Uint8ClampedArray, x: number, y: number) => [
  ...data.slice((y * W + x) * 4, (y * W + x) * 4 + 4),
];

describe('Filter Gallery', () => {
  it.each(ALL)(
    '%s changes the picture, keeps alpha, is the same twice',
    (effect) => {
      const out = galleryEffect(scene(), effect, SETTINGS);
      expect(out.length).toBe(W * H * 4);
      const base = scene().data;
      expect(out).not.toEqual(base);
      for (let q = 3; q < out.length; q += 4) {
        expect(out[q]).toBe(base[q]);
      }
      expect(galleryEffect(scene(), effect, SETTINGS)).toEqual(out);
    },
  );

  it('draws Sketch in the foreground on the background only', () => {
    const colors = {
      ...SETTINGS,
      foreground: [200, 0, 0] as const,
      background: [0, 0, 200] as const,
    };
    for (const effect of [
      'graphic-pen',
      'halftone-pattern',
      'stamp',
      'torn-edges',
    ] as const) {
      const out = galleryEffect(scene(), effect, colors);
      const seen = new Set<string>();
      for (let q = 0; q < out.length; q += 4)
        seen.add(`${out[q]},${out[q + 1]},${out[q + 2]}`);
      expect([...seen].sort(), effect).toEqual(['0,0,200', '200,0,0']);
    }
  });

  it('inks the dark disc and leaves the light paper (Stamp)', () => {
    const out = galleryEffect(scene(), 'stamp', SETTINGS);
    expect(at(out, 16, 16).slice(0, 3)).toEqual([0, 0, 0]);
    expect(at(out, 44, 4).slice(0, 3)).toEqual([255, 255, 255]);
  });

  it('flattens to a few colors (Cutout)', () => {
    const out = galleryEffect(scene(), 'cutout', { ...SETTINGS, detail: 0 });
    const levels = new Set<number>();
    for (let q = 0; q < out.length; q += 4) levels.add(out[q]);
    expect(levels.size).toBeLessThanOrEqual(2);
  });

  it('leads the cells of Stained Glass in the foreground', () => {
    const out = galleryEffect(scene(), 'stained-glass', {
      ...SETTINGS,
      foreground: [10, 250, 10],
    });
    let lead = 0;
    for (let q = 0; q < out.length; q += 4) {
      if (out[q] === 10 && out[q + 1] === 250 && out[q + 2] === 10) lead++;
    }
    expect(lead).toBeGreaterThan(20);
    expect(lead).toBeLessThan(W * H * 0.6);
  });

  it('weaves, lays bricks or sandstone under the picture (Texturizer)', () => {
    const results = (['brick', 'burlap', 'canvas', 'sandstone'] as const).map(
      (texture) =>
        galleryEffect(scene(), 'texturizer', { ...SETTINGS, texture }),
    );
    for (let i = 1; i < results.length; i++)
      expect(results[i]).not.toEqual(results[0]);
  });

  it('moves pixels without changing the colors much (Glass, Ocean Ripple)', () => {
    for (const effect of ['glass', 'ocean-ripple'] as const) {
      const out = galleryEffect(scene(), effect, {
        ...SETTINGS,
        size: 6,
        strength: 100,
      });
      // Far from the disc the ramp only moves sideways: colors stay ramp colors.
      const [r, g] = at(out, 40, 28);
      expect(Math.abs(g - r * 0.8)).toBeLessThan(4);
    }
  });

  it('grows with strength (Film Grain)', () => {
    const spread = (strength: number) => {
      const out = galleryEffect(scene(), 'film-grain', {
        ...SETTINGS,
        strength,
        detail: 0,
      });
      let sum = 0;
      const base = scene().data;
      for (let q = 0; q < out.length; q += 4) sum += Math.abs(out[q] - base[q]);
      return sum;
    };
    expect(spread(100)).toBeGreaterThan(spread(20) * 2);
  });

  it('glows at edges only, dark elsewhere (Glowing Edges)', () => {
    const out = galleryEffect(scene(), 'glowing-edges', SETTINGS);
    // Flat ramp far from the disc: near black.
    expect(Math.max(...at(out, 40, 4).slice(0, 3))).toBeLessThan(40);
    // The disc's rim glows.
    let rim = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < 32; x++) rim = Math.max(rim, at(out, x, y)[0]);
    }
    expect(rim).toBeGreaterThan(120);
  });

  it('draws charcoal dark and chalk light on a middle gray (Chalk & Charcoal)', () => {
    const out = galleryEffect(scene(), 'chalk-charcoal', SETTINGS);
    // The dark disc in charcoal, the light right side in chalk.
    expect(at(out, 16, 16)[0]).toBeLessThan(110);
    expect(at(out, 44, 16)[0]).toBeGreaterThan(140);
  });
});
