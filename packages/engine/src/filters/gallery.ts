import { boxBlur } from '../core/pixels/box-blur';
import { motionBlur } from './blurs';
import { displace } from './displace';
import { hash } from './hash';
import { blankOf, copyOf, type LevelPicture, type Levels } from './levels';
import { cells, crystallize } from './pixelate';
import { fromPlanes, toPlanes } from './planes';
import { diffuse, findEdges, oilPaint, rankFilter } from './stylize';

/*
 * Photoshop's Filter Gallery: its Artistic, Brush Strokes, Sketch, Texture
 * and Distort effects, each as a painter or a printmaker would make it from
 * the picture's light, edges and colors. The Sketch effects draw in the
 * foreground color on the background color, as Photoshop's do. Sizes are
 * in pixels of the picture they work on (the caller scales them for a
 * smaller copy); randomness comes from a hash of the place, so a render
 * is the same every time. Pure, on RGBA levels (`levels.ts`); alpha is
 * kept. The 8-bit engine gives bytes, rounded at each stage it stores;
 * the GPU engine floats (0–255), the same math with nothing rounded and
 * the picture's light kept past white and below black. What an effect
 * works out from the light to weigh by (ink, a glow, a sheen, the edges'
 * strength, a displacement map) reads it within 0–255, as bytes hold it,
 * so light past white weighs as white; lifting toward white never brings
 * light past it down, and light is never multiplied below black.
 */

export type Picture<T extends Levels = Uint8ClampedArray> = LevelPicture<T>;
type Rgb = readonly [number, number, number];

export const GALLERY_EFFECTS = {
  artistic: [
    'colored-pencil',
    'cutout',
    'dry-brush',
    'film-grain',
    'fresco',
    'neon-glow',
    'paint-daubs',
    'palette-knife',
    'plastic-wrap',
    'poster-edges',
    'rough-pastels',
    'smudge-stick',
    'sponge',
    'underpainting',
    'watercolor',
  ],
  'brush-strokes': [
    'accented-edges',
    'angled-strokes',
    'crosshatch',
    'dark-strokes',
    'ink-outlines',
    'spatter',
    'sprayed-strokes',
    'sumi-e',
  ],
  sketch: [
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
    'water-paper',
  ],
  texture: [
    'craquelure',
    'grain',
    'mosaic-tiles',
    'patchwork',
    'stained-glass',
    'texturizer',
  ],
  distort: ['diffuse-glow', 'glass', 'ocean-ripple'],
  stylize: ['glowing-edges'],
} as const;

export type GalleryEffect =
  (typeof GALLERY_EFFECTS)[keyof typeof GALLERY_EFFECTS][number];

export const TEXTURES = ['brick', 'burlap', 'canvas', 'sandstone'] as const;
export const HALFTONES = ['dot', 'line', 'circle'] as const;
export const GRAINS = ['regular', 'horizontal', 'vertical', 'speckle'] as const;

export type GallerySettings = {
  /** A brush, cell or stroke size, in pixels. */
  size: number;
  /** 0–10: levels, edge width, sharpness, as each effect has it. */
  detail: number;
  /** 0–100: how strong. */
  strength: number;
  /** Where light comes from, or which way strokes run, in degrees. */
  angle: number;
  foreground: Rgb;
  background: Rgb;
  texture: (typeof TEXTURES)[number];
  halftone: (typeof HALFTONES)[number];
  grain: (typeof GRAINS)[number];
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Light within 0–255, as an effect weighs by it (bytes always are). */
const level = (v: number) => Math.min(255, Math.max(0, v));

/** `v` lifted `t` (0–1) of the way to white; light past white stays. */
const lifted = (v: number, t: number) => v + Math.max(0, 255 - v) * t;

/** Each pixel's light, 0–255. */
function lumaOf({ data, width, height }: LevelPicture): Float32Array {
  const out = new Float32Array(width * height);
  for (let p = 0; p < out.length; p++) {
    out[p] =
      0.299 * data[p * 4] + 0.587 * data[p * 4 + 1] + 0.114 * data[p * 4 + 2];
  }
  return out;
}

/** A copy of one value a pixel, blurred like a Gaussian of `sigma`. */
function blurred(
  values: Float32Array,
  width: number,
  height: number,
  sigma: number,
) {
  const out = Float32Array.from(values);
  boxBlur(out, width, height, sigma, 1);
  return out;
}

/** Noise 0–255, the same each time for a `salt`, softened by `sigma`. */
function noise(width: number, height: number, salt: number, sigma = 0) {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) out[y * width + x] = hash(x, y, salt) * 255;
  }
  if (sigma < 0.3) return out;
  const soft = blurred(out, width, height, sigma);
  // Blurring pulls it to the middle: spread it back.
  let low = 255;
  let high = 0;
  for (const v of soft) {
    low = Math.min(low, v);
    high = Math.max(high, v);
  }
  const span = Math.max(1, high - low);
  for (let p = 0; p < soft.length; p++)
    soft[p] = ((soft[p] - low) / span) * 255;
  return soft;
}

/**
 * How lit each pixel of a height map is, light from `angle`: 1 flat, more
 * facing the light, less facing away, `depth` how steep.
 */
function shade(
  height: Float32Array,
  width: number,
  rows: number,
  angle: number,
  depth: number,
): Float32Array {
  const out = new Float32Array(height.length);
  const rad = (angle * Math.PI) / 180;
  const lx = Math.cos(rad);
  const ly = -Math.sin(rad);
  const at = (x: number, y: number) =>
    height[
      Math.min(rows - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < width; x++) {
      const gx = (at(x + 1, y) - at(x - 1, y)) / 2;
      const gy = (at(x, y + 1) - at(x, y - 1)) / 2;
      out[y * width + x] = 1 + ((gx * lx + gy * ly) / 255) * depth;
    }
  }
  return out;
}

/** Edges' strength, 0–1, as Find Edges sees them (each channel's line within 0–255). */
function edgesOf(p: LevelPicture): Float32Array {
  const lines = findEdges(p);
  const out = new Float32Array(p.width * p.height);
  for (let q = 0; q < out.length; q++) {
    const light =
      0.299 * level(lines[q * 4]) +
      0.587 * level(lines[q * 4 + 1]) +
      0.114 * level(lines[q * 4 + 2]);
    out[q] = 1 - light / 255;
  }
  return out;
}

function posterize<T extends Levels>(data: T, levels: number): T {
  const out = copyOf(data);
  const step = 255 / Math.max(1, levels - 1);
  for (let i = 0; i < out.length; i++) {
    if (i % 4 !== 3) out[i] = Math.round(out[i] / step) * step;
  }
  return out;
}

/** Each pixel `ink` (0–1) of the way from the background to the foreground. */
function twoTone<T extends Levels>(
  p: LevelPicture<T>,
  ink: Float32Array,
  s: GallerySettings,
) {
  const out = copyOf(p.data);
  for (let q = 0; q < ink.length; q++) {
    const t = clamp01(ink[q]);
    for (let c = 0; c < 3; c++) {
      out[q * 4 + c] =
        s.background[c] + (s.foreground[c] - s.background[c]) * t;
    }
  }
  return out;
}

/** Each pixel's color times `by` (one factor a pixel, none below 0). */
function lit<T extends Levels>(p: LevelPicture<T>, by: Float32Array) {
  const out = copyOf(p.data);
  for (let q = 0; q < by.length; q++) {
    const k = Math.max(0, by[q]);
    for (let c = 0; c < 3; c++) out[q * 4 + c] = p.data[q * 4 + c] * k;
  }
  return out;
}

/** Smeared along `angle` by `length` pixels. */
function smeared<T extends Levels>(
  p: LevelPicture<T>,
  angle: number,
  length: number,
) {
  const out = copyOf(p.data);
  fromPlanes(
    motionBlur(toPlanes(p.data, p.width, p.height), angle, length),
    out,
  );
  return out;
}

/** Noise drawn out into strokes along `angle`, 0–255: a texture, made in bytes on both engines. */
function strokes(
  width: number,
  height: number,
  angle: number,
  length: number,
  salt: number,
) {
  const n = noise(width, height, salt);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let q = 0; q < n.length; q++) {
    data[q * 4] = data[q * 4 + 1] = data[q * 4 + 2] = n[q];
    data[q * 4 + 3] = 255;
  }
  const drawn = smeared({ data, width, height }, angle, length);
  const out = new Float32Array(n.length);
  let low = 255;
  let high = 0;
  for (let q = 0; q < out.length; q++) {
    out[q] = drawn[q * 4];
    low = Math.min(low, out[q]);
    high = Math.max(high, out[q]);
  }
  const span = Math.max(1, high - low);
  for (let q = 0; q < out.length; q++) out[q] = ((out[q] - low) / span) * 255;
  return out;
}

/** Where each pixel sits in a texture, 0–255 high. */
export function textureHeight(
  kind: GallerySettings['texture'],
  width: number,
  height: number,
  size: number,
): Float32Array {
  const out = new Float32Array(width * height);
  const cell = Math.max(2, size);
  if (kind === 'sandstone') return noise(width, height, 41, cell / 4);
  const rough = kind === 'burlap' ? noise(width, height, 42, 0.8) : null;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const q = y * width + x;
      if (kind === 'brick') {
        const row = Math.floor(y / cell);
        const bx = (x + (row % 2 ? cell : 0)) % (cell * 2);
        const by = y % cell;
        const mortar = Math.min(bx, cell * 2 - bx, by, cell - by);
        out[q] = mortar < cell * 0.08 ? 0 : 180 + Math.min(75, mortar * 8);
      } else {
        // A weave: threads across and down, over and under.
        const u = (2 * Math.PI * x) / cell;
        const v = (2 * Math.PI * y) / cell;
        const over = Math.sign(Math.sin(u / 2) * Math.sin(v / 2));
        const weave = 128 + 64 * (Math.cos(u) * over + Math.cos(v) * -over);
        out[q] = rough ? weave * 0.6 + rough[q] * 0.4 : weave;
      }
    }
  }
  return out;
}

/**
 * Displaced by a height map's slopes, `amount` pixels at its steepest: the
 * map within 0–255, in bytes on the 8-bit engine, unrounded in floats.
 */
function displacedBy<T extends Levels>(
  p: LevelPicture<T>,
  heightMap: Float32Array,
  amount: number,
) {
  const { width, height } = p;
  const map = blankOf(p.data, width * height * 4);
  const at = (x: number, y: number) =>
    heightMap[
      Math.min(height - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const q = (y * width + x) * 4;
      map[q] = level(128 + (at(x + 1, y) - at(x - 1, y)) * 2);
      map[q + 1] = level(128 + (at(x, y + 1) - at(x, y - 1)) * 2);
      map[q + 3] = 255;
    }
  }
  // Displace moves 128 levels × scale %: `amount` pixels for a full slope.
  const scale = (amount / 128) * 100;
  return displace(p, { data: map, width, height }, scale, scale, 'repeat');
}

/** The picture as the effect makes it; its alpha stays the picture's. */
export function galleryEffect<T extends Levels>(
  p: LevelPicture<T>,
  effect: GalleryEffect,
  s: GallerySettings,
): T {
  const out = made(p, effect, s);
  for (let q = 3; q < out.length; q += 4) out[q] = p.data[q];
  return out;
}

/** Paper Cutout's median: in the square `radius` pixels round, posterized to `levels`. */
export const cutoutOf = (s: GallerySettings) => ({
  radius: Math.max(1, Math.max(1, s.size) / 2),
  levels: 2 + Math.round(s.detail * 0.6),
});

function made<T extends Levels>(
  p: LevelPicture<T>,
  effect: GalleryEffect,
  s: GallerySettings,
): T {
  const { width, height } = p;
  const size = Math.max(1, s.size);
  const k = s.strength / 100;
  switch (effect) {
    case 'cutout': {
      const { radius, levels } = cutoutOf(s);
      return posterize(rankFilter(p, radius, 0.5), levels);
    }
    case 'dry-brush':
      return posterize(oilPaint(p, size), 4 + Math.round(s.detail));
    case 'palette-knife':
      return posterize(oilPaint(p, size * 2), 6);
    case 'film-grain': {
      const light = lumaOf(p);
      const out = copyOf(p.data);
      for (let q = 0; q < light.length; q++) {
        const l = level(light[q]) / 255;
        const grain =
          (hash(q % width, Math.floor(q / width), 31) - 0.5) *
          120 *
          k *
          (1 - l * l);
        const glow = l ** 4 * s.detail * 6;
        for (let c = 0; c < 3; c++)
          out[q * 4 + c] = p.data[q * 4 + c] + grain + glow;
      }
      return out;
    }
    case 'poster-edges': {
      const flat = posterize(p.data, 2 + Math.round(s.detail * 0.6));
      const edges = edgesOf(p);
      const by = edges.map((e) => 1 - clamp01(e * k * 4));
      return lit({ data: flat, width, height }, by);
    }
    case 'watercolor': {
      const paint = oilPaint(p, size);
      boxBlur(paint, width, height, 1);
      const edges = edgesOf({ data: paint, width, height });
      const light = lumaOf({ data: paint, width, height });
      const by = edges.map(
        (e, q) =>
          (1 - clamp01(e * k * 3)) * (0.7 + 0.3 * (level(light[q]) / 255)),
      );
      return lit({ data: paint, width, height }, by);
    }
    case 'plastic-wrap': {
      const relief = shade(
        blurred(lumaOf(p), width, height, size),
        width,
        height,
        s.angle,
        6 + s.detail * 2,
      );
      const out = copyOf(p.data);
      for (let q = 0; q < relief.length; q++) {
        const sheen = clamp01((relief[q] - 1) * 4 * k);
        for (let c = 0; c < 3; c++) {
          out[q * 4 + c] = lifted(p.data[q * 4 + c], sheen);
        }
      }
      return out;
    }
    case 'sponge': {
      const holes = noise(width, height, 33, size / 2);
      const base = oilPaint(p, 1);
      const by = holes.map((n) => 1 - (n / 255 - 0.5) * k);
      return lit({ data: base, width, height }, by);
    }
    case 'neon-glow': {
      const glow = blurred(edgesOf(p), width, height, size);
      const out = copyOf(p.data);
      for (let q = 0; q < glow.length; q++) {
        const g = clamp01(glow[q] * k * 8);
        for (let c = 0; c < 3; c++) {
          out[q * 4 + c] = p.data[q * 4 + c] * 0.35 + s.foreground[c] * g;
        }
      }
      return out;
    }
    case 'accented-edges': {
      const edges = edgesOf(p);
      const out = copyOf(p.data);
      for (let q = 0; q < edges.length; q++) {
        const e = clamp01(edges[q] * (1 + s.detail));
        for (let c = 0; c < 3; c++) {
          out[q * 4 + c] = lifted(p.data[q * 4 + c] * (1 - k * 0.4), e);
        }
      }
      return out;
    }
    case 'angled-strokes':
    case 'crosshatch': {
      const length = size * 2;
      const one = smeared(p, s.angle, length);
      const other = smeared(p, s.angle - 90, length);
      const light = lumaOf(p);
      const out = copyOf(p.data);
      const marks =
        effect === 'crosshatch'
          ? strokes(width, height, s.angle, length, 34)
          : null;
      for (let q = 0; q < light.length; q++) {
        // Light parts stroke one way, dark parts the other (Angled Strokes);
        // both ways at once, hatched (Crosshatch).
        const t = effect === 'crosshatch' ? 0.5 : light[q] > 128 ? 0 : 1;
        const hatch = marks ? 1 - (marks[q] / 255 - 0.5) * k * 0.6 : 1;
        for (let c = 0; c < 3; c++) {
          const i = q * 4 + c;
          out[i] = (one[i] * (1 - t) + other[i] * t) * hatch;
        }
      }
      return out;
    }
    case 'ink-outlines': {
      const flat = posterize(p.data, 6);
      const edges = edgesOf(p);
      const by = edges.map((e) => 1 - clamp01(e * (2 + s.detail) * k * 2));
      return lit({ data: flat, width, height }, by);
    }
    case 'spatter':
      return diffuse(p, 'normal', size);
    case 'sumi-e': {
      const soft = copyOf(p.data);
      boxBlur(soft, width, height, size / 2);
      const light = lumaOf({ data: soft, width, height });
      const ink = edgesOf(p);
      const by = light.map(
        (l, q) => (level(l) / 255) ** (k * 1.5) * (1 - clamp01(ink[q] * 2)),
      );
      return lit({ data: soft, width, height }, by);
    }
    case 'bas-relief': {
      const relief = shade(
        blurred(lumaOf(p), width, height, Math.max(1, size / 2)),
        width,
        height,
        s.angle,
        4 + s.detail * 2,
      );
      return twoTone(
        p,
        relief.map((r) => 0.5 - (r - 1) * 2),
        s,
      );
    }
    case 'charcoal': {
      const light = lumaOf(p);
      const marks = strokes(width, height, s.angle, size * 3, 35);
      const edges = edgesOf(p);
      return twoTone(
        p,
        light.map(
          (l, q) =>
            ((255 - level(l)) / 255) * (0.4 + k) * (0.5 + marks[q] / 255) +
            edges[q] * (s.detail / 5),
        ),
        s,
      );
    }
    case 'chrome': {
      const light = blurred(lumaOf(p), width, height, size);
      const out = copyOf(p.data);
      for (let q = 0; q < light.length; q++) {
        const v =
          128 +
          127 *
            Math.cos((level(light[q]) / 255) * Math.PI * (1 + s.detail / 3));
        out[q * 4] = out[q * 4 + 1] = out[q * 4 + 2] = v;
      }
      return out;
    }
    case 'graphic-pen': {
      const light = lumaOf(p);
      const marks = strokes(width, height, s.angle, size * 4, 36);
      return twoTone(
        p,
        light.map((l, q) =>
          ((255 - level(l)) / 255) * (0.5 + k) > marks[q] / 255 ? 1 : 0,
        ),
        s,
      );
    }
    case 'halftone-pattern': {
      const light = lumaOf(p);
      const ink = light.map((l, q) =>
        halftoneInk(s, q % width, Math.floor(q / width), width, height, l),
      );
      return twoTone(p, ink, s);
    }
    case 'photocopy': {
      const light = lumaOf(p);
      const soft = blurred(light, width, height, size);
      return twoTone(
        p,
        light.map((l, q) =>
          clamp01(((soft[q] - l) / 255) * (4 + s.detail * 2) + (k - 0.5) * 0.3),
        ),
        s,
      );
    }
    case 'stamp':
    case 'reticulation':
    case 'torn-edges': {
      const light = blurred(lumaOf(p), width, height, s.detail / 2);
      const grit =
        effect === 'reticulation'
          ? noise(width, height, 37)
          : effect === 'torn-edges'
            ? noise(width, height, 38, 1)
            : null;
      const level = 255 * k;
      return twoTone(
        p,
        light.map((l, q) => {
          const v = grit
            ? l + (grit[q] - 128) * (effect === 'reticulation' ? 0.8 : 0.5)
            : l;
          return v < level ? 1 : 0;
        }),
        s,
      );
    }
    case 'craquelure': {
      const { owner, distance } = cells(width, height, size * 4);
      // Cracks where a pixel's cell meets another.
      const crack = new Float32Array(owner.length);
      for (let q = 0; q < owner.length; q++) {
        const x = q % width;
        const right = x + 1 < width ? owner[q + 1] : owner[q];
        const below = q + width < owner.length ? owner[q + width] : owner[q];
        crack[q] =
          right !== owner[q] || below !== owner[q]
            ? 0
            : 255 - Math.min(255, distance[q] * 2);
      }
      return lit(
        p,
        shade(
          blurred(crack, width, height, 1),
          width,
          height,
          s.angle,
          1 + s.detail * k,
        ),
      );
    }
    case 'grain': {
      const out = copyOf(p.data);
      for (let q = 0; q < width * height; q++) {
        const x = q % width;
        const y = Math.floor(q / width);
        let n: number;
        if (s.grain === 'horizontal') n = hash(0, y, 39) - 0.5;
        else if (s.grain === 'vertical') n = hash(x, 0, 39) - 0.5;
        else if (s.grain === 'speckle') {
          const v = hash(x, y, 39);
          n = v > 0.97 ? 1 : v < 0.03 ? -1 : 0;
        } else n = hash(x, y, 39) - 0.5;
        for (let c = 0; c < 3; c++)
          out[q * 4 + c] =
            p.data[q * 4 + c] + n * 255 * k * (0.4 + s.detail / 20);
      }
      return out;
    }
    case 'mosaic-tiles':
    case 'patchwork': {
      const tile = size * (effect === 'patchwork' ? 2 : 3);
      const source =
        effect === 'patchwork' ? crystallizeSquares(p, tile) : p.data;
      return lit(
        { data: source, width, height },
        shade(
          bevelHeight(width, height, tile),
          width,
          height,
          s.angle,
          0.5 + s.detail * 0.3 * (0.5 + k),
        ),
      );
    }
    case 'stained-glass': {
      const cell = size * 3;
      const glass = crystallize(p, cell);
      const { owner } = cells(width, height, cell);
      const border = Math.max(1, Math.round(s.detail / 2));
      const out = copyOf(glass);
      for (let q = 0; q < owner.length; q++) {
        const x = q % width;
        const y = Math.floor(q / width);
        let lead = false;
        for (let d = 1; d <= border && !lead; d++) {
          if (x + d < width && owner[q + d] !== owner[q]) lead = true;
          if (y + d < height && owner[q + d * width] !== owner[q]) lead = true;
        }
        if (lead) for (let c = 0; c < 3; c++) out[q * 4 + c] = s.foreground[c];
      }
      return out;
    }
    case 'texturizer': {
      const relief = textureHeight(s.texture, width, height, size * 4);
      return lit(
        p,
        shade(
          relief,
          width,
          height,
          s.angle,
          (0.5 + s.detail * 0.2) * (0.5 + k),
        ),
      );
    }
    case 'diffuse-glow': {
      const light = lumaOf(p);
      const threshold = 255 - s.detail * 20;
      const glow = blurred(
        light.map((l) => (l > threshold ? 255 : 0)),
        width,
        height,
        size,
      );
      const out = copyOf(p.data);
      for (let q = 0; q < glow.length; q++) {
        const g = (glow[q] / 255) * k;
        const grit =
          (hash(q % width, Math.floor(q / width), 40) - 0.5) * 20 * k;
        for (let c = 0; c < 3; c++) {
          const v = p.data[q * 4 + c];
          out[q * 4 + c] = v + (s.background[c] - v) * g + grit;
        }
      }
      return out;
    }
    case 'colored-pencil': {
      // Pencil hatched in the picture's colors over paper as light as
      // `detail` says, pressed harder at edges and in the dark.
      const light = lumaOf(p);
      const edges = edgesOf(p);
      const hatch = strokes(width, height, s.angle, size * 3, 45);
      const paper = (s.detail / 10) * 255;
      const out = copyOf(p.data);
      for (let q = 0; q < light.length; q++) {
        const ink =
          clamp01(edges[q] * 2 + (1 - level(light[q]) / 255) * (0.5 + k)) *
          (0.35 + (0.65 * hatch[q]) / 255);
        for (let c = 0; c < 3; c++) {
          out[q * 4 + c] = paper + (p.data[q * 4 + c] - paper) * ink;
        }
      }
      return out;
    }
    case 'fresco': {
      const paint = posterize(oilPaint(p, size), 3 + Math.round(s.detail / 2));
      const edges = edgesOf({ data: paint, width, height });
      const light = lumaOf({ data: paint, width, height });
      // Dark brush edges and deep shadows, as wet plaster takes them.
      const by = edges.map(
        (e, q) =>
          (1 - clamp01(e * k * 3)) *
          (0.75 + 0.5 * (level(light[q]) / 255 - 0.5)),
      );
      return lit({ data: paint, width, height }, by);
    }
    case 'paint-daubs': {
      const paint = oilPaint(p, size);
      const soft = copyOf(paint);
      boxBlur(soft, width, height, Math.max(1, size / 2));
      const sharp = (s.detail / 5) * k * 2;
      const out = copyOf(paint);
      for (let i = 0; i < out.length; i++) {
        if (i % 4 !== 3) out[i] = paint[i] + (paint[i] - soft[i]) * sharp;
      }
      return out;
    }
    case 'rough-pastels': {
      const drawn = smeared(p, s.angle, size * 3);
      const relief = shade(
        textureHeight('canvas', width, height, size * 4),
        width,
        height,
        s.angle + 90,
        (0.5 + s.detail * 0.2) * (0.5 + k),
      );
      return lit({ data: drawn, width, height }, relief);
    }
    case 'smudge-stick': {
      const drawn = smeared(p, s.angle, size * 2);
      const light = lumaOf({ data: drawn, width, height });
      const threshold = 255 - s.detail * 15;
      const out = copyOf(drawn);
      for (let q = 0; q < light.length; q++) {
        // The light parts brighten, as a smudge stick lifts them.
        const lift = clamp01((light[q] - threshold) / 40) * k;
        for (let c = 0; c < 3; c++) {
          out[q * 4 + c] = lifted(drawn[q * 4 + c], lift);
        }
      }
      return out;
    }
    case 'underpainting': {
      const paint = oilPaint(p, size);
      boxBlur(paint, width, height, Math.max(1, size / 2));
      const relief = shade(
        textureHeight('canvas', width, height, size * 4),
        width,
        height,
        s.angle,
        (0.3 + s.detail * 0.15) * (0.5 + k),
      );
      // Softer: the paint thinned toward a middle gray.
      for (let i = 0; i < paint.length; i++) {
        if (i % 4 !== 3) paint[i] = 128 + (paint[i] - 128) * (1 - k * 0.3);
      }
      return lit({ data: paint, width, height }, relief);
    }
    case 'dark-strokes': {
      const length = size * 2;
      const one = smeared(p, s.angle, length);
      const other = smeared(p, s.angle - 90, length);
      const light = lumaOf(p);
      const out = copyOf(p.data);
      for (let q = 0; q < light.length; q++) {
        // Dark parts in short dark strokes, light parts in long light ones.
        const dark = light[q] < 128;
        for (let c = 0; c < 3; c++) {
          const i = q * 4 + c;
          out[i] = dark
            ? one[i] * (1 - k * 0.6)
            : lifted(other[i], k * (s.detail / 20));
        }
      }
      return out;
    }
    case 'sprayed-strokes':
      return displacedBy(
        p,
        strokes(width, height, s.angle, size * 3, 46),
        size * k * 0.6,
      );
    case 'chalk-charcoal': {
      // Charcoal in the dark parts, chalk in the light, on a middle gray.
      const light = lumaOf(p);
      const charcoal = strokes(width, height, s.angle, size * 3, 47);
      const chalk = strokes(width, height, s.angle + 90, size * 3, 48);
      return twoTone(
        p,
        light.map((l, q) => {
          const t = (level(l) - 128) / 128;
          return t < 0
            ? 0.5 - t * (0.5 + k) * (charcoal[q] / 255)
            : 0.5 - t * (0.5 + k) * (chalk[q] / 255);
        }),
        s,
      );
    }
    case 'conte-crayon': {
      const light = lumaOf(p);
      const grain = textureHeight('canvas', width, height, size * 4);
      return twoTone(
        p,
        light.map(
          (l, q) =>
            ((255 - level(l)) / 255) *
            (0.5 + k) *
            (0.6 + 0.4 * (grain[q] / 255) + s.detail / 50),
        ),
        s,
      );
    }
    case 'note-paper':
    case 'plaster': {
      // Pressed into paper (Note Paper) or cast in plaster: the dark parts
      // raised from the rest, lit from the side.
      const soft = blurred(lumaOf(p), width, height, Math.max(1, size / 2));
      const level = 255 * k;
      const ink = soft.map((l) => (l < level ? 1 : 0));
      const raised = blurred(
        ink.map((v) => v * 255),
        width,
        height,
        1 + s.detail / 4,
      );
      const flat = twoTone(p, ink, s);
      const grit =
        effect === 'note-paper' ? noise(width, height, 49, 0.6) : null;
      const relief = shade(
        grit ? raised.map((v, q) => v + (grit[q] - 128) * 0.2) : raised,
        width,
        height,
        s.angle,
        effect === 'plaster' ? 3 + s.detail : 1 + s.detail / 2,
      );
      return lit({ data: flat, width, height }, relief);
    }
    case 'water-paper': {
      // Colors run down the paper's fibres and lighten.
      const run = smeared(p, 90, size * 2);
      const fibres = strokes(width, height, 90, size * 4, 50);
      const out = copyOf(run);
      for (let q = 0; q < fibres.length; q++) {
        const by = 0.88 + 0.12 * (fibres[q] / 255) + s.detail / 100;
        for (let c = 0; c < 3; c++) {
          out[q * 4 + c] = lifted(run[q * 4 + c], 0.35 * k) * by;
        }
      }
      return out;
    }
    case 'glowing-edges': {
      // The edges glow in the picture's own colors on black.
      const glow = blurred(edgesOf(p), width, height, Math.max(0.5, size / 4));
      const out = copyOf(p.data);
      for (let q = 0; q < glow.length; q++) {
        // Soft changes (a gradient) stay dark; edges light up.
        const g = clamp01((glow[q] * 4 - 0.4) * (1 + s.detail / 2) * (0.5 + k));
        for (let c = 0; c < 3; c++) {
          out[q * 4 + c] = lifted(p.data[q * 4 + c], 0.3) * g;
        }
      }
      return out;
    }
    case 'glass':
      return displacedBy(p, noise(width, height, 43, size * 2), size * k * 0.5);
    case 'ocean-ripple': {
      const ripples = noise(width, height, 44, size).map(
        (n) => 128 + 127 * Math.sin((n / 255) * Math.PI * 6),
      );
      return displacedBy(p, ripples, size * k * 0.4);
    }
  }
}

/** Halftone Pattern's ink at (x, y), its light `l` (`lumaOf`'s): 1 where the dark is over the pattern. */
export function halftoneInk(
  s: GallerySettings,
  x: number,
  y: number,
  width: number,
  height: number,
  l: number,
) {
  const cell = Math.max(1, s.size) * 2;
  const k = s.strength / 100;
  let pattern: number;
  if (s.halftone === 'line')
    pattern = 0.5 + 0.5 * Math.sin((2 * Math.PI * y) / cell);
  else if (s.halftone === 'circle') {
    const r = Math.hypot(x - width / 2, y - height / 2);
    pattern = 0.5 + 0.5 * Math.sin((2 * Math.PI * r) / cell);
  } else {
    const dx = (x % cell) / cell - 0.5;
    const dy = (y % cell) / cell - 0.5;
    pattern = Math.min(1, Math.hypot(dx, dy) * Math.SQRT2);
  }
  const dark = clamp01((255 - level(l)) / 255 + (k - 0.5) * 0.5);
  return dark > pattern ? 1 : 0;
}

/** Tiles `tile` pixels across, each beveled: 0 at its grout, up to 255 inside. */
export function bevelHeight(width: number, height: number, tile: number) {
  const bevel = new Float32Array(width * height);
  for (let q = 0; q < bevel.length; q++) {
    const x = (q % width) % tile;
    const y = Math.floor(q / width) % tile;
    const edge = Math.min(x, y, tile - 1 - x, tile - 1 - y);
    bevel[q] =
      edge < Math.max(1, tile * 0.08) ? 0 : 128 + Math.min(127, edge * 20);
  }
  return bevel;
}

/** Each square `tile` pixels across filled with its mean color. */
function crystallizeSquares<T extends Levels>(
  p: LevelPicture<T>,
  tile: number,
): T {
  const out = copyOf(p.data);
  const t = Math.max(1, Math.round(tile));
  for (let y0 = 0; y0 < p.height; y0 += t) {
    for (let x0 = 0; x0 < p.width; x0 += t) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let y = y0; y < Math.min(p.height, y0 + t); y++) {
        for (let x = x0; x < Math.min(p.width, x0 + t); x++) {
          const q = (y * p.width + x) * 4;
          sum[0] += p.data[q];
          sum[1] += p.data[q + 1];
          sum[2] += p.data[q + 2];
          n++;
        }
      }
      for (let y = y0; y < Math.min(p.height, y0 + t); y++) {
        for (let x = x0; x < Math.min(p.width, x0 + t); x++) {
          const q = (y * p.width + x) * 4;
          out[q] = sum[0] / n;
          out[q + 1] = sum[1] / n;
          out[q + 2] = sum[2] / n;
        }
      }
    }
  }
  return out;
}
