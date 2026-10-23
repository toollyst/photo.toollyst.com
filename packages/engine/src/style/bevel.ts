import {
  type Alpha,
  blankLike,
  blur,
  distanceToShape,
  invert,
  type Levels,
  shift,
} from './alpha';
import { contourCurve } from './contour';

/*
 * Bevel & Emboss and Satin, as alpha from what a layer draws (Photoshop's
 * model), next to the other effects' masks (`effects.ts`). A bevel raises
 * the shape into a height field (smooth: the shape blurred; chisel: the
 * straight distance to its edge), lights it from `angle` at `altitude`,
 * and splits the light into a highlight (screened on) and a shadow
 * (multiplied). Plain arithmetic; lengths in % of the shorter side, `unit`
 * its pixels per %.
 */

export type BevelKind = 'inner' | 'outer' | 'emboss' | 'pillow';
export type BevelTechnique = 'smooth' | 'chisel';

export type BevelStyle = {
  kind: BevelKind;
  technique: BevelTechnique;
  /** 1–1000 %: how steep the sides are. */
  depth: number;
  /** Down sinks the shape instead of raising it. */
  down: boolean;
  size: number;
  soften: number;
  /** Degrees the light comes from, counterclockwise from the right. */
  angle: number;
  /** Degrees above the picture, 0–90. */
  altitude: number;
  highlightColor: string;
  highlightOpacity: number;
  shadowColor: string;
  shadowOpacity: number;
  /** How the highlight and the shade mix (canvas blends: screen and multiply). */
  highlightBlend: string;
  shadowBlend: string;
  /** The contour of the bevel's sides, and of its light (gloss). */
  contour: string;
  gloss: string;
  /** Its light is the document's (Photoshop's Use Global Light). */
  global?: boolean;
};

export type SatinStyle = {
  color: string;
  opacity: number;
  blend: string;
  angle: number;
  distance: number;
  size: number;
  invert: boolean;
  /** The contour its sheen goes through (`style/contour.ts`). */
  contour?: string;
};

const smoothstep = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/**
 * The height (0–1) of each pixel: rising over `size` pixels from the edge,
 * inward (inner), outward (outer), or both (emboss); a pillow sinks the
 * edge itself.
 */
function heightField(
  alpha: Alpha<Levels>,
  style: BevelStyle,
  size: number,
): Float32Array {
  const count = alpha.width * alpha.height;
  const height = new Float32Array(count);
  const outer = style.kind === 'outer';
  const both = style.kind === 'emboss' || style.kind === 'pillow';
  if (style.technique === 'chisel') {
    const outside = distanceToShape(alpha);
    const inside = distanceToShape(invert(alpha));
    const reach = both ? size / 2 : size;
    for (let p = 0; p < count; p++) {
      // Signed: up into the shape, down away from it.
      const d = alpha.data[p] >= 127.5 ? inside[p] : -outside[p];
      const h = outer
        ? 1 + Math.min(0, d) / reach
        : both
          ? 0.5 + d / (2 * reach)
          : d / reach;
      height[p] = Math.max(0, Math.min(1, h));
    }
  } else {
    const soft = blur(alpha, (both ? size / 2 : size) / 2);
    for (let p = 0; p < count; p++) {
      const s = soft.data[p] / 255;
      height[p] = outer
        ? Math.min(1, s * 2)
        : both
          ? s
          : Math.max(0, s * 2 - 1);
    }
    if (!outer && !both) {
      for (let p = 0; p < count; p++) height[p] = smoothstep(height[p]);
    }
  }
  if (style.kind === 'pillow') {
    // Up inside and outside, down at the edge.
    for (let p = 0; p < count; p++) height[p] = Math.abs(height[p] - 0.5) * 2;
  }
  return height;
}

/** Where a bevel lights its shape (highlight) and shades it (shadow), and where it shows. */
export function bevelMasks<D extends Levels>(
  alpha: Alpha<D>,
  style: BevelStyle,
  unit: number,
): { highlight: Alpha<D>; shadow: Alpha<D> } {
  const { width, height: rows } = alpha;
  const size = Math.max(1, style.size * unit);
  const field = heightField(alpha, style, size);
  if (style.contour !== 'linear') {
    // The sides' profile: ringed, rounded or stepped.
    const curve = contourCurve(style.contour);
    for (let p = 0; p < field.length; p++) field[p] = curve(field[p]);
  }
  // The light through the gloss contour; a flat face's as the base.
  const gloss = contourCurve(style.gloss);
  const sign = style.down ? -1 : 1;
  // How steep: a depth of 100 % rises the size's height over the size.
  const steep = (sign * style.depth) / 100;
  const angle = (style.angle * Math.PI) / 180;
  const altitude = (Math.max(0, Math.min(90, style.altitude)) * Math.PI) / 180;
  // Toward the light; y runs down the picture.
  const lx = Math.cos(angle) * Math.cos(altitude);
  const ly = -Math.sin(angle) * Math.cos(altitude);
  const lz = Math.sin(altitude);
  const flat = gloss(lz);
  const highlight = blankLike(alpha.data, width * rows);
  const shadow = blankLike(alpha.data, width * rows);
  const at = (x: number, y: number) =>
    field[
      Math.min(rows - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ];
  const outer = style.kind === 'outer';
  const inner = style.kind === 'inner';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const a = alpha.data[p] / 255;
      // Where it shows: inside, outside, or both.
      const where = inner ? a : outer ? 1 - a : 1;
      if (where <= 0) continue;
      const gx = ((at(x + 1, y) - at(x - 1, y)) / 2) * size * steep;
      const gy = ((at(x, y + 1) - at(x, y - 1)) / 2) * size * steep;
      const n = Math.hypot(gx, gy, 1);
      const lit = gloss(Math.max(0, (-gx * lx - gy * ly + lz) / n));
      // Against a flat face, lit as it is.
      const change = lit - flat;
      if (change > 0)
        highlight[p] = Math.min(1, change / (1 - flat + 1e-3)) * where * 255;
      else shadow[p] = Math.min(1, -change / (flat + 1e-3)) * where * 255;
    }
  }
  const soften = style.soften * unit;
  return soften > 0.3
    ? {
        highlight: blur({ data: highlight, width, height: rows }, soften / 2),
        shadow: blur({ data: shadow, width, height: rows }, soften / 2),
      }
    : {
        highlight: { data: highlight, width, height: rows },
        shadow: { data: shadow, width, height: rows },
      };
}

/**
 * Satin: the shape set off both ways along `angle` and blurred, where the
 * two differ, inside the shape: the sheen of folded cloth.
 */
export function satinMask<D extends Levels>(
  alpha: Alpha<D>,
  satin: SatinStyle,
  unit: number,
): Alpha<D> {
  const radians = (satin.angle * Math.PI) / 180;
  const d = satin.distance * unit;
  const dx = Math.cos(radians) * d;
  const dy = -Math.sin(radians) * d;
  const sigma = (satin.size * unit) / 2;
  const a = blur(shift(alpha, dx, dy), sigma);
  const b = blur(shift(alpha, -dx, -dy), sigma);
  const curve = satin.contour ? contourCurve(satin.contour) : null;
  const data = blankLike(alpha.data, alpha.data.length);
  for (let p = 0; p < data.length; p++) {
    let v = Math.abs(a.data[p] - b.data[p]);
    if (curve) v = Math.max(0, Math.min(1, curve(v / 255))) * 255;
    data[p] = ((satin.invert ? 255 - v : v) * alpha.data[p]) / 255;
  }
  return { ...alpha, data };
}
