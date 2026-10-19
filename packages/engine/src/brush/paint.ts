import { boxBlur } from '../core/box-blur';
import { patternTile } from '../core/pattern';
import type { BrushBlend, BrushTexture, Stroke } from '../core/types';
import { type Dab, strokeDabs } from './dabs';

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

/** A texture's lightness (0–1) at a pixel, its features `scale` pixels across. */
export function textureAt(
  kind: BrushTexture,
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

/** The pixels `dabs` may touch on a `width` × `height` picture, or null when none. */
export function dabsBox(
  dabs: readonly Dab[],
  width: number,
  height: number,
): { x: number; y: number; width: number; height: number } | null {
  let x0 = width;
  let y0 = height;
  let x1 = 0;
  let y1 = 0;
  for (const dab of dabs) {
    const r = dab.size / 2 + 1;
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

/** The paint `stroke` lays on a `width` × `height` picture, or null where nothing shows. */
export function paintedStroke(
  stroke: Stroke,
  width: number,
  height: number,
  seed = 1,
): Painted | null {
  const brush = stroke.brush ?? {};
  const dabs = strokeDabs(stroke, width, height, seed);
  const box = dabsBox(dabs, width, height);
  if (!box) return null;
  const { x: x0, y: y0 } = box;
  const x1 = x0 + box.width;
  const y1 = y0 + box.height;
  const w = x1 - x0;
  const h = y1 - y0;
  const data = new Float32Array(w * h * 4);
  const hardness = (brush.hardness ?? 100 - (stroke.soft ?? 0)) / 100;
  const aliased = brush.aliased === true;
  for (const dab of dabs) {
    if (dab.alpha <= 0) continue;
    const r = dab.size / 2 + 1;
    const [cr, cg, cb] = dab.color.map((c) => c / 255);
    const fromY = Math.max(y0, Math.floor(dab.y - r));
    const toY = Math.min(y1, Math.ceil(dab.y + r));
    const fromX = Math.max(x0, Math.floor(dab.x - r));
    const toX = Math.min(x1, Math.ceil(dab.x + r));
    for (let y = fromY; y < toY; y++) {
      for (let x = fromX; x < toX; x++) {
        const cover = tipCover(
          x + 0.5 - dab.x,
          y + 0.5 - dab.y,
          dab,
          hardness,
          aliased,
        );
        if (cover <= 0) continue;
        const a = cover * dab.alpha;
        const at = ((y - y0) * w + x - x0) * 4;
        const keep = 1 - a;
        data[at] = cr * a + data[at] * keep;
        data[at + 1] = cg * a + data[at + 1] * keep;
        data[at + 2] = cb * a + data[at + 2] * keep;
        data[at + 3] = a + data[at + 3] * keep;
      }
    }
  }
  const side = Math.min(width, height);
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
    const sigma = Math.max(1, (stroke.size / 100) * side * 0.12);
    boxBlur(alpha, w, h, sigma, 1);
    for (let p = 0; p < alpha.length; p++) {
      const k = 0.5 + 0.5 * (1 - Math.min(1, alpha[p]));
      for (let c = 0; c < 4; c++) data[p * 4 + c] *= k;
    }
  }
  if (brush.texture) {
    const scale = Math.max(1, ((brush.textureScale ?? 2) / 100) * side);
    const depth = (brush.textureDepth ?? 50) / 100;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = textureAt(brush.texture, x + x0, y + y0, scale);
        const k = 1 - depth * (1 - t);
        const at = (y * w + x) * 4;
        for (let c = 0; c < 4; c++) data[at + c] *= k;
      }
    }
  }
  const opacity = (brush.opacity ?? 100) / 100;
  if (opacity < 1) for (let k = 0; k < data.length; k++) data[k] *= opacity;
  return { x: x0, y: y0, width: w, height: h, data };
}

const BLENDS: Record<
  Exclude<BrushBlend, 'normal' | 'behind'>,
  (b: number, s: number) => number
> = {
  multiply: (b, s) => b * s,
  screen: (b, s) => b + s - b * s,
  overlay: (b, s) => (b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)),
  darken: Math.min,
  lighten: Math.max,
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
