import {
  decodeTip,
  type Tip,
  tipAsset,
  tipAt,
  tipFor,
} from '../core/brush/brush-tip';
import { channelBlend } from '../core/color/blend-modes';
import { type PatternName, patternTile } from '../core/paint/pattern';
import { STROKE_SIZE } from '../core/path/stroke';
import { boxBlur } from '../core/pixels/box-blur';
import type {
  Brush,
  BrushBlend,
  DualBlend,
  Stroke,
  TextureMode,
} from '../core/types';
import { type Dab, seeded, strokeDabs } from './dabs';

/*
 * A brush stroke painted on pixels, as Photoshop paints one: the dabs
 * (`dabs.ts`) laid into the stroke's own paint (each over the last, so low
 * flow builds up where they overlap), the texture cut in and the wet edges
 * pooled, all of it no more than the brush's opacity, then the stroke put
 * on the layer by its blend (behind paints only where the layer is clear,
 * the eraser takes away). Straight RGBA bytes in and out. Pure.
 */

/** A stroke's own paint over the box it covers: premultiplied RGB and alpha, 0–1. */
export type Painted = {
  x: number;
  y: number;
  width: number;
  height: number;
  data: Float32Array;
};

/** How much of a tip covers a pixel `dx`, `dy` from its middle. */
export function tipCover(
  dx: number,
  dy: number,
  dab: Pick<Dab, 'size' | 'angle' | 'roundness'>,
  hardness: number,
  aliased: boolean,
): number {
  const radius = dab.size / 2;
  const cos = Math.cos(dab.angle);
  const sin = Math.sin(dab.angle);
  const u = (dx * cos + dy * sin) / radius;
  const v = (-dx * sin + dy * cos) / (radius * dab.roundness);
  const d = Math.hypot(u, v);
  if (aliased) return d <= 1 ? 1 : 0;
  // A pixel's worth of smoothing at the edge, across the tip's narrow way.
  const edge = Math.max(0, Math.min(1, (1 - d) * radius * dab.roundness + 0.5));
  if (d <= hardness || hardness >= 1) return edge;
  const t = (d - hardness) / (1 - hardness);
  const fall = 1 - t * t * (3 - 2 * t);
  return Math.max(0, Math.min(edge, fall));
}

const fract = (n: number) => n - Math.floor(n);
const hash = (x: number, y: number) =>
  fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);

function valueNoise(x: number, y: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash(x0, y0);
  const b = hash(x0 + 1, y0);
  const c = hash(x0, y0 + 1);
  const d = hash(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** A made texture's lightness (0–1) at a pixel, its features `scale` pixels across. */
export function textureAt(
  kind: 'noise' | 'canvas' | 'paper',
  x: number,
  y: number,
  scale: number,
): number {
  const u = x / scale;
  const v = y / scale;
  if (kind === 'noise') return hash(Math.floor(u * 4), Math.floor(v * 4));
  if (kind === 'canvas') {
    // Threads over and under: a weave.
    const warp = 0.5 + 0.5 * Math.sin(u * Math.PI * 2);
    const weft = 0.5 + 0.5 * Math.sin(v * Math.PI * 2);
    const over = (Math.floor(u) + Math.floor(v)) % 2 ? warp : weft;
    return 0.35 + 0.65 * over;
  }
  // Rough paper: noise at four scales.
  let sum = 0;
  let weight = 0;
  for (let octave = 0, f = 1, w = 1; octave < 4; octave++, f *= 2, w /= 2) {
    sum += valueNoise(u * f, v * f) * w;
    weight += w;
  }
  return sum / weight;
}

/** How light a picture that repeats is at a spot of it, between its pixels, 0–1. */
function grainAt({ width, height, data }: Tip, x: number, y: number): number {
  const fx = x - 0.5;
  const fy = y - 0.5;
  const tx = fract(fx);
  const ty = fract(fy);
  const at = (value: number, size: number) => ((value % size) + size) % size;
  const x0 = at(Math.floor(fx), width);
  const y0 = at(Math.floor(fy), height) * width;
  const x1 = x0 + 1 < width ? x0 + 1 : 0;
  const y1 = y0 + width < data.length ? y0 + width : 0;
  const above = data[y0 + x0] + (data[y0 + x1] - data[y0 + x0]) * tx;
  const under = data[y1 + x0] + (data[y1 + x1] - data[y1 + x0]) * tx;
  return (above + (under - above) * ty) / 255;
}

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/**
 * A brush's texture as lightness (0–1) at a picture pixel: made, or a
 * pattern's (its dark parts the texture's low), with its invert,
 * brightness and contrast; null when it has none. Fixed to the picture,
 * so every stroke meets the same texture (Photoshop's Protect Texture).
 */
export function brushTexture(
  brush: Brush,
  side: number,
): ((x: number, y: number) => number) | null {
  const kind = brush.texture;
  if (!kind) return null;
  const scale = Math.max(1, ((brush.textureScale ?? 2) / 100) * side);
  let raw: (x: number, y: number) => number;
  if (tipAsset(kind)) {
    // A picture's own grain, one of it `scale` wide, read between its pixels.
    const whole = decodeTip(kind);
    if (!whole) return null;
    const tile = tipFor(whole, scale);
    const across = tile.width / scale;
    raw = (x, y) => grainAt(tile, x * across, y * across);
  } else if (kind === 'noise' || kind === 'canvas' || kind === 'paper') {
    raw = (x, y) => textureAt(kind, x, y, scale);
  } else {
    const tile = patternTile(kind as PatternName, scale, '#000000', '#ffffff');
    raw = (x, y) => {
      const tx = ((Math.floor(x) % tile.width) + tile.width) % tile.width;
      const ty = ((Math.floor(y) % tile.height) + tile.height) % tile.height;
      return tile.data[(ty * tile.width + tx) * 4] / 255;
    };
  }
  const invert = brush.textureInvert === true;
  const lift = (brush.textureBrightness ?? 0) / 300;
  const contrast = brush.textureContrast ?? 0;
  const gain = contrast >= 0 ? 1 + contrast / 25 : 1 + contrast / 50;
  if (!invert && !lift && gain === 1) return raw;
  return (x, y) => {
    const t = invert ? 1 - raw(x, y) : raw(x, y);
    return clamp01((t - 0.5) * gain + 0.5 + lift);
  };
}

/**
 * Paint's coverage `c` (0–1) where the texture is `t`, cut in `depth`
 * deep (0–1), by Photoshop's texture modes: multiply, subtract and darken
 * take the texture's dark parts away; the rest blend coverage with the
 * texture and are mixed in by depth; height lays paint first into the
 * texture's high parts, sharply or (linear) softly.
 */
export function textured(
  c: number,
  t: number,
  depth: number,
  mode: TextureMode = 'multiply',
): number {
  const cut = depth * (1 - t);
  let f: number;
  switch (mode) {
    case 'multiply':
      return c * (1 - cut);
    case 'subtract':
      return clamp01(c - cut);
    case 'darken':
      return Math.min(c, 1 - cut);
    case 'overlay':
    case 'color-dodge':
    case 'color-burn':
    case 'linear-burn':
      f = channelBlend(mode)(c, t);
      break;
    case 'hard-mix':
      // No paint where the tip doesn't reach.
      f = c > 0 ? channelBlend(mode)(c, t) : 0;
      break;
    case 'height':
      f = clamp01((c + t - 1) * 10);
      break;
    case 'linear-height':
      f = clamp01((c + t - 1) * 2);
      break;
  }
  return clamp01(c + depth * (f - c));
}

/** Noise in a tip's soft edge (Photoshop's Noise): a pixel there is all paint or none, as likely as it was covered. */
const noisy = (cover: number, x: number, y: number, dab: number) =>
  cover >= 1 ? 1 : hash(x + dab * 0.618, y + dab * 0.382) < cover ? 1 : 0;

/** How much of a sampled tip covers a pixel `dx`, `dy` from its middle: its longer side is the dab's size. */
export function sampledCover(
  dx: number,
  dy: number,
  dab: Pick<Dab, 'size' | 'angle' | 'roundness' | 'flipX' | 'flipY'>,
  tip: Tip,
  aliased: boolean,
): number {
  const cos = Math.cos(dab.angle);
  const sin = Math.sin(dab.angle);
  let u = dx * cos + dy * sin;
  let v = (-dx * sin + dy * cos) / dab.roundness;
  if (dab.flipX) u = -u;
  if (dab.flipY) v = -v;
  const scale = Math.max(tip.width, tip.height) / dab.size;
  const cover = tipAt(
    tip,
    u * scale + tip.width / 2,
    v * scale + tip.height / 2,
  );
  return aliased ? (cover >= 0.5 ? 1 : 0) : cover;
}

/** How far from a dab's middle its tip may reach, in pixels. */
export const dabReach = (dab: Pick<Dab, 'size'>, sampled = false) =>
  (sampled ? dab.size * Math.SQRT1_2 : dab.size / 2) + 1;

/** A brush's tip: a sampled one (null for round), how hard its edge is (0–1), and whether it is hard-edged. */
export type BrushTip = { tip: Tip | null; hardness: number; aliased: boolean };

/** How wide a stroke is, in pixels of a picture. */
const widthOf = (stroke: Stroke, width: number, height: number) =>
  (stroke.size / 100) * Math.min(width, height);

/** The brush's tip as `stroke` paints with it, `size` pixels wide. */
export function brushTip(
  brush: Brush,
  stroke: Stroke,
  size = Number.POSITIVE_INFINITY,
): BrushTip {
  const tip = brush.tip ? decodeTip(brush.tip) : null;
  return {
    tip: tip && tipFor(tip, size),
    hardness: (brush.hardness ?? 100 - (stroke.soft ?? 0)) / 100,
    aliased: brush.aliased === true,
  };
}

/**
 * Whether a brush's paint is its dabs alone, then its opacity: no noise,
 * dual tip, texture, pattern or wet edges worked over them.
 */
export const dabsAlone = (brush: Brush) =>
  !brush.noise &&
  !brush.dual &&
  !brush.texture &&
  !brush.pattern &&
  !brush.wetEdges;

/** How much of the brush's tip, round or sampled, covers a pixel from a dab's middle. */
export function brushCover(brush: Brush, stroke: Stroke, size?: number) {
  const { tip, hardness, aliased } = brushTip(brush, stroke, size);
  return {
    sampled: tip !== null,
    tip,
    hardness,
    aliased,
    cover: (dx: number, dy: number, dab: Dab) =>
      tip
        ? sampledCover(dx, dy, dab, tip, aliased)
        : tipCover(dx, dy, dab, hardness, aliased),
  };
}

/** The pixels `dabs` may touch on a `width` × `height` picture, or null when none. */
export function dabsBox(
  dabs: readonly Dab[],
  width: number,
  height: number,
  sampled = false,
): { x: number; y: number; width: number; height: number } | null {
  let x0 = width;
  let y0 = height;
  let x1 = 0;
  let y1 = 0;
  for (const dab of dabs) {
    const r = dabReach(dab, sampled);
    x0 = Math.min(x0, Math.floor(dab.x - r));
    y0 = Math.min(y0, Math.floor(dab.y - r));
    x1 = Math.max(x1, Math.ceil(dab.x + r));
    y1 = Math.max(y1, Math.ceil(dab.y + r));
  }
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(width, x1);
  y1 = Math.min(height, y1);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** How a dual brush's second marks (`b`) meet the tip's cover (`a`), 0–1. */
const DUAL: Record<DualBlend, (a: number, b: number) => number> = {
  multiply: channelBlend('multiply'),
  darken: channelBlend('darken'),
  // No paint where the second tip leaves none.
  'color-burn': (a, b) => (b <= 0 ? 0 : channelBlend('color-burn')(a, b)),
  'linear-burn': channelBlend('linear-burn'),
  'hard-mix': channelBlend('hard-mix'),
};

/** The stroke a dual brush's second tip marks: along the same line, by its own size, spacing and scattering. */
export function secondStroke(stroke: Stroke): Stroke {
  const brush = stroke.brush ?? {};
  return {
    ...stroke,
    size: Math.max(
      STROKE_SIZE.min,
      (stroke.size * (brush.dualSize ?? 50)) / 100,
    ),
    soft: 0,
    brush: {
      spacing: brush.dualSpacing ?? 25,
      scatter: brush.dualScatter,
      count: brush.dualCount,
      tip: brush.dualTip,
      smoothing: brush.smoothing,
    },
  };
}

/**
 * Where a dual brush's second tip marks the box along the stroke: its own
 * dabs (size a share of the brush's, its spacing, scattering and count),
 * laid over each other at full paint. 0–1 per pixel of the box.
 */
export function dualMarks(
  stroke: Stroke,
  box: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
  seed: number,
): Float32Array {
  const second = secondStroke(stroke);
  const dabs = strokeDabs(second, width, height, seed * 31 + 5);
  const { sampled, cover } = brushCover(
    second.brush ?? {},
    second,
    widthOf(second, width, height),
  );
  const out = new Float32Array(box.width * box.height);
  for (const dab of dabs) {
    const r = dabReach(dab, sampled);
    const fromY = Math.max(box.y, Math.floor(dab.y - r));
    const toY = Math.min(box.y + box.height, Math.ceil(dab.y + r));
    const fromX = Math.max(box.x, Math.floor(dab.x - r));
    const toX = Math.min(box.x + box.width, Math.ceil(dab.x + r));
    for (let y = fromY; y < toY; y++) {
      for (let x = fromX; x < toX; x++) {
        const c = cover(x + 0.5 - dab.x, y + 0.5 - dab.y, dab);
        if (c <= 0) continue;
        const at = (y - box.y) * box.width + x - box.x;
        out[at] = c + out[at] * (1 - c);
      }
    }
  }
  return out;
}

/** A box of the picture, in its pixels. */
export type Box = { x: number; y: number; width: number; height: number };

/** What of a stroke's dabs is laid and worked over: its brush read once. */
type Painting = {
  stroke: Stroke;
  brush: Brush;
  sampled: boolean;
  cover: (dx: number, dy: number, dab: Dab) => number;
  /** How hard the edge of a round tip is (0–1), and whether it has no smoothing. */
  hardness: number;
  aliased: boolean;
  /** The picture that is its tip, when one is. */
  tip: Tip | null;
  /** The picture's shorter side. */
  side: number;
  texture: ReturnType<typeof brushTexture>;
  depth: number;
  mode: TextureMode;
  /** How deep the texture cuts into each dab, where it cuts into each. */
  depths: ((index: number) => number) | null;
};

/** A stroke's brush made ready to lay its dabs on a `width` × `height` picture. */
export function paintingOf(
  stroke: Stroke,
  width: number,
  height: number,
  seed = 1,
): Painting {
  const brush = stroke.brush ?? {};
  const side = Math.min(width, height);
  const texture = brushTexture(brush, side);
  const depth = (brush.textureDepth ?? 50) / 100;
  // Texture Each Tip: each dab cut as it is laid, its depth varied.
  const tipDepth = seeded(seed * 104_729 + 3);
  const jitter = (brush.textureDepthJitter ?? 0) / 100;
  const least = Math.min(depth, (brush.textureMinDepth ?? 0) / 100);
  const depths: number[] = [];
  return {
    stroke,
    brush,
    ...brushCover(brush, stroke, widthOf(stroke, width, height)),
    side,
    texture,
    depth,
    mode: brush.textureMode ?? 'multiply',
    depths:
      texture && brush.textureEachTip
        ? (index) => {
            while (depths.length <= index)
              depths.push(Math.max(least, depth * (1 - jitter * tipDepth())));
            return depths[index];
          }
        : null,
  };
}

/** The box of `within` a dab may touch. */
const dabIn = (dab: Dab, within: Box, sampled: boolean) => {
  const r = dabReach(dab, sampled);
  return {
    fromY: Math.max(within.y, Math.floor(dab.y - r)),
    toY: Math.min(within.y + within.height, Math.ceil(dab.y + r)),
    fromX: Math.max(within.x, Math.floor(dab.x - r)),
    toX: Math.min(within.x + within.width, Math.ceil(dab.x + r)),
  };
};

/** `layDabs` of a round tip alone (`tipCover`), a large one's thousands of pixels each as few steps as can be. */
function layRound(
  data: Float32Array,
  onto: Box,
  { hardness, aliased }: Painting,
  dab: Dab,
  within: Box,
) {
  if (dab.alpha <= 0) return;
  const { alpha } = dab;
  const [r, g, b] = dab.color.map((c) => (c / 255) * alpha);
  const { fromY, toY, fromX, toX } = dabIn(dab, within, false);
  const radius = dab.size / 2;
  const narrow = radius * dab.roundness;
  const cos = Math.cos(dab.angle);
  const sin = Math.sin(dab.angle);
  const soft = 1 - hardness;
  // Within so much of its radius a pixel is covered whole.
  const solid = aliased ? 1 : Math.min(hardness, 1 - 0.5 / narrow);
  const inner = solid > 0 ? solid * solid : -1;
  const outer = aliased ? 1 : (1 + 0.5 / narrow) ** 2;
  const left = 1 - alpha;
  for (let y = fromY; y < toY; y++) {
    const dy = y + 0.5 - dab.y;
    let at = ((y - onto.y) * onto.width + fromX - onto.x) * 4;
    for (let x = fromX; x < toX; x++, at += 4) {
      const dx = x + 0.5 - dab.x;
      const u = (dx * cos + dy * sin) / radius;
      const v = (dy * cos - dx * sin) / narrow;
      const far = u * u + v * v;
      if (far <= inner) {
        data[at] = r + data[at] * left;
        data[at + 1] = g + data[at + 1] * left;
        data[at + 2] = b + data[at + 2] * left;
        data[at + 3] = alpha + data[at + 3] * left;
        continue;
      }
      if (far >= outer || aliased) continue;
      // The edge as `tipCover` has it.
      const d = Math.sqrt(far);
      let cover = Math.min(1, (1 - d) * narrow + 0.5);
      if (soft > 0 && d > hardness) {
        const t = (d - hardness) / soft;
        cover = Math.min(cover, 1 - t * t * (3 - 2 * t));
      }
      if (cover <= 0) continue;
      const keep = 1 - cover * alpha;
      data[at] = r * cover + data[at] * keep;
      data[at + 1] = g * cover + data[at + 1] * keep;
      data[at + 2] = b * cover + data[at + 2] * keep;
      data[at + 3] = alpha * cover + data[at + 3] * keep;
    }
  }
}

/** `layDabs` of a tip that is a picture alone (`sampledCover`), as few steps a pixel as can be. */
function laySampled(
  data: Float32Array,
  onto: Box,
  { tip, aliased }: Painting,
  dab: Dab,
  within: Box,
) {
  if (dab.alpha <= 0 || !tip) return;
  const { alpha } = dab;
  const [r, g, b] = dab.color.map((c) => (c / 255) * alpha);
  const { fromY, toY, fromX, toX } = dabIn(dab, within, true);
  const { width: tw, height: th, data: texels } = tip;
  const scale = Math.max(tw, th) / dab.size;
  // A pixel to the right, and one down, on the tip.
  const cos = Math.cos(dab.angle) * scale * (dab.flipX ? -1 : 1);
  const sin = Math.sin(dab.angle) * scale * (dab.flipX ? -1 : 1);
  const down = (scale / dab.roundness) * (dab.flipY ? -1 : 1);
  const [vx, vy] = [-Math.sin(dab.angle) * down, Math.cos(dab.angle) * down];
  for (let y = fromY; y < toY; y++) {
    const dy = y + 0.5 - dab.y;
    const dx = fromX + 0.5 - dab.x;
    // Where the texels it lies between have their middles.
    let fx = dx * cos + dy * sin + tw / 2 - 0.5;
    let fy = dx * vx + dy * vy + th / 2 - 0.5;
    let at = ((y - onto.y) * onto.width + fromX - onto.x) * 4;
    for (let x = fromX; x < toX; x++, at += 4, fx += cos, fy += vx) {
      if (fx <= -1 || fy <= -1 || fx >= tw || fy >= th) continue;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const row = y0 * tw + x0;
      const west = x0 >= 0;
      const east = x0 + 1 < tw;
      let sum = 0;
      if (y0 >= 0) {
        if (west) sum += texels[row] * (1 - tx) * (1 - ty);
        if (east) sum += texels[row + 1] * tx * (1 - ty);
      }
      if (y0 + 1 < th) {
        if (west) sum += texels[row + tw] * (1 - tx) * ty;
        if (east) sum += texels[row + tw + 1] * tx * ty;
      }
      if (sum <= 0) continue;
      const cover = aliased ? (sum >= 127.5 ? 1 : 0) : sum / 255;
      if (!cover) continue;
      const keep = 1 - cover * alpha;
      data[at] = r * cover + data[at] * keep;
      data[at + 1] = g * cover + data[at + 1] * keep;
      data[at + 2] = b * cover + data[at + 2] * keep;
      data[at + 3] = alpha * cover + data[at + 3] * keep;
    }
  }
}

/**
 * Lays dabs `from` up to `to` into a stroke's own paint (premultiplied, 0–1,
 * over `onto`), nowhere but in `within`. `dual`: a dual brush's second marks
 * over the same box as the paint.
 */
export function layDabs(
  data: Float32Array,
  onto: Box,
  painting: Painting,
  dabs: readonly Dab[],
  from = 0,
  to = dabs.length,
  within = onto,
  dual: Float32Array | null = null,
) {
  const { brush, sampled, cover: coverOf, texture, mode, depths } = painting;
  if (!brush.noise && !dual && !depths) {
    const lay = painting.tip ? laySampled : layRound;
    for (let index = from; index < to; index++) {
      lay(data, onto, painting, dabs[index], within);
    }
    return;
  }
  const meet = DUAL[brush.dualBlend ?? 'multiply'];
  for (let index = from; index < to; index++) {
    const dab = dabs[index];
    const deep = depths ? depths(index) : 0;
    if (dab.alpha <= 0) continue;
    const [cr, cg, cb] = dab.color.map((c) => c / 255);
    const { fromY, toY, fromX, toX } = dabIn(dab, within, sampled);
    for (let y = fromY; y < toY; y++) {
      for (let x = fromX; x < toX; x++) {
        let cover = coverOf(x + 0.5 - dab.x, y + 0.5 - dab.y, dab);
        if (cover <= 0) continue;
        if (brush.noise) cover = noisy(cover, x, y, index);
        const at = ((y - onto.y) * onto.width + x - onto.x) * 4;
        if (dual) cover = meet(cover, dual[at / 4]);
        if (depths && texture)
          cover = textured(cover, texture(x, y), deep, mode);
        if (cover <= 0) continue;
        const a = cover * dab.alpha;
        const keep = 1 - a;
        data[at] = cr * a + data[at] * keep;
        data[at + 1] = cg * a + data[at + 1] * keep;
        data[at + 2] = cb * a + data[at + 2] * keep;
        data[at + 3] = a + data[at + 3] * keep;
      }
    }
  }
}

/** How far a wet edge looks for where the paint thins out, in pixels. */
const wetReach = (stroke: Stroke, side: number) =>
  Math.max(1, (stroke.size / 100) * side * 0.12);

/** How far round a pixel its paint is worked over by what is beside it. */
export const workedOver = ({ brush, stroke, side }: Painting) =>
  brush.wetEdges ? Math.ceil(wetReach(stroke, side) * 3) : 0;

/** Works over the dabs laid in a box: the pattern in their place, wet edges, the texture, the most a stroke covers. */
export function finishPaint(
  data: Float32Array,
  { x: x0, y: y0, width: w, height: h }: Box,
  { stroke, brush, side, texture, depth, mode, depths }: Painting,
) {
  if (brush.pattern) {
    // Pattern stamp: the paint's shape, the pattern's colors, the pattern
    // fixed to the picture as a pattern fill lays it.
    const repeat = Math.max(1, ((brush.patternSize ?? 5) / 100) * side);
    const tile = patternTile(
      brush.pattern,
      repeat,
      brush.patternColor ?? stroke.color ?? '#000000',
      brush.patternBackground ?? 'transparent',
    );
    const turn = ((brush.patternAngle ?? 0) * Math.PI) / 180;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const along = (value: number, size: number) =>
      Math.min(
        size - 1,
        Math.floor((value / repeat - Math.floor(value / repeat)) * size),
      );
    for (let y = 0; y < h; y++) {
      const py = y + y0 + 0.5;
      for (let x = 0; x < w; x++) {
        const at = (y * w + x) * 4;
        const a = data[at + 3];
        if (a <= 0) continue;
        const px = x + x0 + 0.5;
        const tx = along(px * cos + py * sin, tile.width);
        const ty = along(-px * sin + py * cos, tile.height);
        const from = (ty * tile.width + tx) * 4;
        const shown = (tile.data[from + 3] / 255) * a;
        for (let c = 0; c < 3; c++)
          data[at + c] = (tile.data[from + c] / 255) * shown;
        data[at + 3] = shown;
      }
    }
  }
  if (brush.wetEdges) {
    // Paint pools where the stroke thins out: its middle half as strong.
    const alpha = new Float32Array(w * h);
    for (let p = 0; p < alpha.length; p++) alpha[p] = data[p * 4 + 3];
    boxBlur(alpha, w, h, wetReach(stroke, side), 1);
    for (let p = 0; p < alpha.length; p++) {
      const k = 0.5 + 0.5 * (1 - Math.min(1, alpha[p]));
      for (let c = 0; c < 4; c++) data[p * 4 + c] *= k;
    }
  }
  if (texture && !depths) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const at = (y * w + x) * 4;
        const a = data[at + 3];
        if (a <= 0) continue;
        const k = textured(a, texture(x + x0, y + y0), depth, mode) / a;
        for (let c = 0; c < 4; c++) data[at + c] *= k;
      }
    }
  }
  const opacity = (brush.opacity ?? 100) / 100;
  if (opacity < 1) for (let k = 0; k < data.length; k++) data[k] *= opacity;
}

/** The paint `stroke` lays on a `width` × `height` picture, or null where nothing shows. */
export function paintedStroke(
  stroke: Stroke,
  width: number,
  height: number,
  seed = 1,
): Painted | null {
  const painting = paintingOf(stroke, width, height, seed);
  const dabs = strokeDabs(stroke, width, height, seed);
  const box = dabsBox(dabs, width, height, painting.sampled);
  if (!box) return null;
  const data = new Float32Array(box.width * box.height * 4);
  const dual = painting.brush.dual
    ? dualMarks(stroke, box, width, height, seed)
    : null;
  layDabs(data, box, painting, dabs, 0, dabs.length, box, dual);
  finishPaint(data, box, painting);
  return { ...box, data };
}

const BLENDS: Record<
  Exclude<BrushBlend, 'normal' | 'behind'>,
  (b: number, s: number) => number
> = {
  multiply: channelBlend('multiply'),
  screen: channelBlend('screen'),
  overlay: channelBlend('overlay'),
  darken: channelBlend('darken'),
  lighten: channelBlend('lighten'),
};

/**
 * Puts a stroke's paint on `pixels` (straight RGBA bytes, `width` wide):
 * by its blend, or taking away when it erases.
 */
export function layStroke(
  pixels: Uint8ClampedArray,
  width: number,
  painted: Painted,
  blend: BrushBlend = 'normal',
  erase = false,
) {
  const { data } = painted;
  const mix = blend === 'normal' || blend === 'behind' ? null : BLENDS[blend];
  for (let y = 0; y < painted.height; y++) {
    for (let x = 0; x < painted.width; x++) {
      const from = (y * painted.width + x) * 4;
      const as = data[from + 3];
      if (as <= 1e-4) continue;
      const at = ((painted.y + y) * width + painted.x + x) * 4;
      const ab = pixels[at + 3] / 255;
      if (erase) {
        pixels[at + 3] = Math.round(ab * (1 - Math.min(1, as)) * 255);
        continue;
      }
      // Straight colors of what is there, premultiplied ones of the paint.
      let out = 0;
      const color = [0, 0, 0];
      if (blend === 'behind') {
        out = ab + as * (1 - ab);
        for (let c = 0; c < 3; c++) {
          color[c] = (pixels[at + c] / 255) * ab + data[from + c] * (1 - ab);
        }
      } else {
        out = as + ab * (1 - as);
        for (let c = 0; c < 3; c++) {
          const cb = pixels[at + c] / 255;
          let cs = data[from + c];
          if (mix) {
            // W3C: the paint becomes the blend of the two where there is paint under it.
            const straight = cs / as;
            cs = as * ((1 - ab) * straight + ab * mix(cb, straight));
          }
          color[c] = cs + cb * ab * (1 - as);
        }
      }
      if (out <= 0) continue;
      pixels[at] = Math.round((color[0] / out) * 255);
      pixels[at + 1] = Math.round((color[1] / out) * 255);
      pixels[at + 2] = Math.round((color[2] / out) * 255);
      pixels[at + 3] = Math.round(out * 255);
    }
  }
}

/**
 * `layStroke` on straight RGBA floats (0–1, free to go past it): the same
 * rules, nothing rounded or clipped. What the GPU engine's strokes give
 * (`render/gpu/paint/drawing.ts`).
 */
export function layStrokeOnFloats(
  pixels: Float32Array,
  width: number,
  painted: Painted,
  blend: BrushBlend = 'normal',
  erase = false,
) {
  const { data } = painted;
  const mix = blend === 'normal' || blend === 'behind' ? null : BLENDS[blend];
  for (let y = 0; y < painted.height; y++) {
    for (let x = 0; x < painted.width; x++) {
      const from = (y * painted.width + x) * 4;
      const as = data[from + 3];
      if (as <= 1e-4) continue;
      const at = ((painted.y + y) * width + painted.x + x) * 4;
      const ab = pixels[at + 3];
      if (erase) {
        pixels[at + 3] = ab * (1 - Math.min(1, as));
        continue;
      }
      let out: number;
      const color = [0, 0, 0];
      if (blend === 'behind') {
        out = ab + as * (1 - ab);
        for (let c = 0; c < 3; c++) {
          color[c] = pixels[at + c] * ab + data[from + c] * (1 - ab);
        }
      } else {
        out = as + ab * (1 - as);
        for (let c = 0; c < 3; c++) {
          const cb = pixels[at + c];
          let cs = data[from + c];
          if (mix) {
            const straight = cs / as;
            cs = as * ((1 - ab) * straight + ab * mix(cb, straight));
          }
          color[c] = cs + cb * ab * (1 - as);
        }
      }
      if (out <= 0) continue;
      for (let c = 0; c < 3; c++) pixels[at + c] = color[c] / out;
      pixels[at + 3] = out;
    }
  }
}
