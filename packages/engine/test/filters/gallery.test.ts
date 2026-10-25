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

describe('Filter Gallery on floats (the GPU engine)', () => {
  const floats = (p: ReturnType<typeof scene>) => ({
    ...p,
    data: Float32Array.from(p.data),
  });
  /** The scene's colors stretched past white and below black. */
  function bright() {
    const p = floats(scene());
    for (let i = 0; i < p.data.length; i++) {
      if (i % 4 !== 3) p.data[i] = p.data[i] * 2.4 - 60;
    }
    return p;
  }
  /**
   * Effects that store into bytes once (or only whole levels after): their
   * bytes are their floats rounded. The others round a stage first (the
   * oil paint, each blur pass, the edges, a smear, a displacement map), so
   * their floats are nearer the formula than their bytes.
   */
  const ONE_STORE: GalleryEffect[] = [
    'cutout',
    'film-grain',
    'plastic-wrap',
    'angled-strokes',
    'spatter',
    'bas-relief',
    'chalk-charcoal',
    'chrome',
    'conte-crayon',
    'graphic-pen',
    'halftone-pattern',
    'note-paper',
    'photocopy',
    'plaster',
    'reticulation',
    'stamp',
    'torn-edges',
    'craquelure',
    'grain',
    'mosaic-tiles',
    'stained-glass',
    'texturizer',
  ];
  /** Effects drawn in the ink and paper (or gray) only: none of the picture's colors. */
  const INK_ONLY: GalleryEffect[] = [
    'bas-relief',
    'chalk-charcoal',
    'charcoal',
    'chrome',
    'conte-crayon',
    'graphic-pen',
    'halftone-pattern',
    'note-paper',
    'photocopy',
    'plaster',
    'reticulation',
    'stamp',
    'torn-edges',
  ];

  it.each(ALL)('%s gives floats, its alpha, nothing NaN', (effect) => {
    for (const p of [floats(scene()), bright()]) {
      const out = galleryEffect(p, effect, SETTINGS);
      expect(out).toBeInstanceOf(Float32Array);
      expect(out.every(Number.isFinite)).toBe(true);
      for (let q = 3; q < out.length; q += 4) expect(out[q]).toBe(p.data[q]);
    }
  });

  it.each(ONE_STORE)('%s: the bytes are the floats rounded', (effect) => {
    const out = galleryEffect(floats(scene()), effect, SETTINGS);
    expect(Uint8ClampedArray.from(out)).toEqual(
      galleryEffect(scene(), effect, SETTINGS),
    );
  });

  it.each(ALL.filter((effect) => !INK_ONLY.includes(effect)))(
    '%s sees light past white and below black, unclipped',
    (effect) => {
      const p = bright();
      const clipped = {
        ...p,
        data: p.data.map((v) => Math.min(255, Math.max(0, v))),
      };
      expect(galleryEffect(p, effect, SETTINGS)).not.toEqual(
        galleryEffect(clipped, effect, SETTINGS),
      );
    },
  );

  it('keeps light past white (Paper Cutout, Film Grain, Grain, Texturizer)', () => {
    for (const effect of [
      'cutout',
      'film-grain',
      'grain',
      'texturizer',
    ] as const) {
      const out = galleryEffect(bright(), effect, SETTINGS);
      let most = 0;
      for (let i = 0; i < out.length; i++) {
        if (i % 4 !== 3) most = Math.max(most, out[i]);
      }
      expect(most, effect).toBeGreaterThan(400);
    }
  });

  it('weighs light past white as white, and lifts no light down', () => {
    // A flat picture twice as light as white.
    const flat = (v: number) => ({
      width: W,
      height: H,
      data: Float32Array.from({ length: W * H * 4 }, (_, i) =>
        i % 4 === 3 ? 255 : v,
      ),
    });
    // Film Grain's grain fades out at white and stays out past it: the
    // light only glows (detail 5: 30 levels), never by a noise times
    // 1 − l² that grows past white.
    const grain = galleryEffect(flat(510), 'film-grain', SETTINGS);
    expect(new Set(grain.filter((_, i) => i % 4 !== 3))).toEqual(
      new Set([510 + 30]),
    );
    // Accented Edges lifts the edges toward white: past white beside a
    // black half, the edge stays where it is.
    const half = flat(510);
    for (let q = 0; q < W * H; q++) {
      if (q % W < W / 2) half.data.fill(0, q * 4, q * 4 + 3);
    }
    const lifted = galleryEffect(half, 'accented-edges', {
      ...SETTINGS,
      strength: 0,
    });
    for (let q = 0; q < W * H; q++) {
      if (q % W >= W / 2) expect(lifted[q * 4]).toBe(510);
    }
  });
});
