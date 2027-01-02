import type {
  GlowStyle,
  LayerStyle,
  ShadowStyle,
  StrokePosition,
  StyleEffect,
} from '../layers/style';
import {
  type Alpha,
  blankLike,
  blur,
  distanceToShape,
  grow,
  invert,
  isFloat,
  type Levels,
  shift,
  shrink,
} from './alpha';
import { contoured } from './contour';

/*
 * Where each layer style effect shows, as alpha from what the layer draws
 * (Photoshop's model): plain arithmetic, the worker colors and stacks them
 * (`render/style.ts`). On bytes, or on floats for the exact result the GPU
 * engine's (`render/gpu/style.ts`) is measured against. Lengths come in % of the picture's shorter side and
 * `unit` is its pixels per %, so a preview matches the full-size result.
 */

/**
 * How far the light at `angle` (degrees counterclockwise from the right,
 * where it comes from) sets a shadow off by `distance`: away from the light.
 */
export function lightOffset(angle: number, distance: number) {
  const radians = (angle * Math.PI) / 180;
  return {
    dx: -Math.cos(radians) * distance,
    dy: Math.sin(radians) * distance,
  };
}

/**
 * A shadow or glow of `alpha` (what is drawn, or for an inner one what is
 * clear): grown by its spread's share of the size, the rest blurred away,
 * set off from the light. `fill` is what comes in from outside the picture.
 */
function cast<D extends Levels>(
  alpha: Alpha<D>,
  effect: Pick<ShadowStyle, 'size' | 'spread'> &
    Partial<Pick<ShadowStyle, 'angle' | 'distance'>>,
  unit: number,
  fill: number,
): Alpha<D> {
  const size = effect.size * unit;
  const solid = (size * effect.spread) / 100;
  // A Gaussian fades out at about two sigmas: the size is where it ends.
  const soft = blur(grow(alpha, solid), (size - solid) / 2);
  if (!effect.distance) return soft;
  const { dx, dy } = lightOffset(effect.angle ?? 0, effect.distance * unit);
  return shift(soft, dx, dy, fill);
}

/** A drop shadow under what `alpha` draws, through its contour. */
export const dropShadowMask = <D extends Levels>(
  alpha: Alpha<D>,
  shadow: ShadowStyle,
  unit: number,
) => contoured(cast(alpha, shadow, unit, 0), shadow.contour);

/**
 * Photoshop's Precise glow: solid for its spread's share of the size from
 * the shape (`alpha`), then fading straight out by distance, so it keeps
 * the shape's corners; at least as covered as `alpha`.
 */
function precise<D extends Levels>(
  alpha: Alpha<D>,
  { size, spread }: Pick<GlowStyle, 'size' | 'spread'>,
  unit: number,
): Alpha<D> {
  const reach = size * unit;
  const solid = (reach * spread) / 100;
  const distance = distanceToShape(alpha);
  const data = blankLike(alpha.data, alpha.data.length);
  const round = isFloat(data) ? (v: number) => v : Math.round;
  for (let p = 0; p < data.length; p++) {
    // The shape's own edge pixel is half covered, as it is drawn.
    const d = Math.max(0, distance[p] - 0.5);
    const fade =
      d <= solid ? 1 : Math.max(0, 1 - (d - solid) / (reach - solid));
    data[p] = Math.max(alpha.data[p], round(fade * 255));
  }
  return { ...alpha, data };
}

/**
 * A glow's fade with its Range (1–100, 50 leaves it): the part of the fade
 * the contour shapes. Lower keeps it full further out and fades it late;
 * higher spreads it, fainter.
 */
export function ranged<D extends Levels>(mask: Alpha<D>, range = 50): Alpha<D> {
  if (range === 50) return mask;
  const k = 50 / Math.max(1, Math.min(100, range));
  const data = blankLike(mask.data, mask.data.length);
  for (let p = 0; p < data.length; p++) {
    data[p] = Math.min(255, mask.data[p] * k);
  }
  return { ...mask, data };
}

/** An outer glow around what `alpha` draws, through its range and contour. */
export const outerGlowMask = <D extends Levels>(
  alpha: Alpha<D>,
  glow: GlowStyle,
  unit: number,
) =>
  contoured(
    ranged(
      glow.precise
        ? precise(alpha, glow, unit)
        : cast(alpha, { size: glow.size, spread: glow.spread }, unit, 0),
      glow.range,
    ),
    glow.contour,
  );

/**
 * An inner shadow: the clear around the shape, cast inward (its spread is
 * the choke). Shown only where the shape is (the worker draws it on the
 * shape).
 */
export const innerShadowMask = <D extends Levels>(
  alpha: Alpha<D>,
  shadow: ShadowStyle,
  unit: number,
) => contoured(cast(invert(alpha), shadow, unit, 255), shadow.contour);

/**
 * An inner glow, shown only where the shape is: in from the edges, or
 * (`source` center) out from the middle, the edges dark; its spread is
 * the choke.
 */
export function innerGlowMask<D extends Levels>(
  alpha: Alpha<D>,
  glow: GlowStyle,
  unit: number,
): Alpha<D> {
  const clear = invert(alpha);
  const edge = glow.precise
    ? precise(clear, glow, unit)
    : cast(clear, { size: glow.size, spread: glow.spread }, unit, 255);
  return contoured(
    ranged(glow.source === 'center' ? invert(edge) : edge, glow.range),
    glow.contour,
  );
}

/**
 * `mask` with specks left out (Photoshop's Noise), `amount` 0–100: each
 * pixel keeps a share chosen by where it is in the picture (`x`, `y` its
 * window's corner), so the same picture specks the same.
 */
export function speckled<D extends Levels>(
  mask: Alpha<D>,
  amount: number,
  x: number,
  y: number,
): Alpha<D> {
  if (amount <= 0) return mask;
  const share = Math.min(100, amount) / 100;
  const data = blankLike(mask.data, mask.data.length);
  for (let row = 0; row < mask.height; row++) {
    for (let column = 0; column < mask.width; column++) {
      const p = row * mask.width + column;
      if (!mask.data[p]) continue;
      data[p] = mask.data[p] * (1 - share * dither(column + x, row + y));
    }
  }
  return { ...mask, data };
}

/**
 * A gradient's colors along it: 256 straight RGBA colors (the nearest
 * taken), or its straight RGBA (0–255) at any place 0–1 along it.
 */
export type Ramp =
  | Uint8ClampedArray
  | ((along: number) => readonly [number, number, number, number]);

/**
 * A glow of `mask` in a gradient's colors (Photoshop's glow gradient): RGBA,
 * each pixel the color of `ramp` (the glow's edge first) as far along it as
 * the glow has faded, its colors scattered by `jitter` 0–100 (by where it
 * is in the picture, `x`, `y` its window's corner). The ramp's see-through
 * end fades it; where the glow ends it ends, softly.
 */
export function glowPixels<D extends Levels>(
  mask: Alpha<D>,
  ramp: Ramp,
  jitter: number,
  x: number,
  y: number,
): D {
  const out = blankLike(mask.data, mask.data.length * 4);
  const scatter = Math.min(100, Math.max(0, jitter)) / 100;
  for (let row = 0; row < mask.height; row++) {
    for (let column = 0; column < mask.width; column++) {
      const p = row * mask.width + column;
      const value = mask.data[p];
      if (!value) continue;
      let along = 1 - value / 255;
      if (scatter) {
        // Another hash than the noise's, so the two do not line up.
        along += scatter * (dither(column + x, row + y + 0x5bd1) - 0.5);
      }
      const t = Math.max(0, Math.min(1, along));
      const to = p * 4;
      if (typeof ramp === 'function') {
        const [r, g, b, a] = ramp(t);
        out[to] = r;
        out[to + 1] = g;
        out[to + 2] = b;
        out[to + 3] = a * Math.min(1, value / 8);
        continue;
      }
      const from = Math.round(t * 255) * 4;
      out[to] = ramp[from];
      out[to + 1] = ramp[from + 1];
      out[to + 2] = ramp[from + 2];
      out[to + 3] = ramp[from + 3] * Math.min(1, value / 8);
    }
  }
  return out;
}

/** A number in [0, 1) for a pixel, the same each time (an integer hash). */
function dither(x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** `mask` only where `alpha` is: for an effect drawn with a blend that would reach past the shape. */
export function within<D extends Levels>(
  mask: Alpha<D>,
  alpha: Alpha<D>,
): Alpha<D> {
  const data = blankLike(mask.data, mask.data.length);
  // Bytes round half up; floats keep all of it.
  const half = isFloat(data) ? 0 : 127;
  for (let p = 0; p < data.length; p++) {
    data[p] = (mask.data[p] * alpha.data[p] + half) / 255;
  }
  return { ...mask, data };
}

/**
 * A stroke `width` long: `outside` drawn under the shape (the shape grown),
 * `inside` drawn on the shape (all of it but the shape shrunk). Center
 * strokes take half of each.
 */
export function strokeMasks<D extends Levels>(
  alpha: Alpha<D>,
  width: number,
  position: StrokePosition,
  unit: number,
): { outside: Alpha<D> | null; inside: Alpha<D> | null } {
  const px = width * unit;
  const out = position === 'outside' ? px : position === 'center' ? px / 2 : 0;
  const into = position === 'inside' ? px : position === 'center' ? px / 2 : 0;
  return {
    outside: out > 0 ? grow(alpha, out) : null,
    inside: into > 0 ? invert(shrink(alpha, into)) : null,
  };
}

/**
 * `strokeMasks` round `outline` (a shape's own, where its fill is seen
 * through) instead of what shows of it: each side kept beside or inside the
 * outline, so neither shows through the fill.
 */
export function outlinedMasks<D extends Levels>(
  outline: Alpha<D>,
  width: number,
  position: StrokePosition,
  unit: number,
): { outside: Alpha<D> | null; inside: Alpha<D> | null } {
  const { outside, inside } = strokeMasks(outline, width, position, unit);
  return {
    outside: outside && within(outside, invert(outline)),
    inside: inside && within(inside, outline),
  };
}

/** What a stroke's gradient runs across, as in Photoshop: the shape in `box` with as much of the stroke as is outside it. */
export function strokeBox(
  box: { x: number; y: number; width: number; height: number },
  { width, position }: { width: number; position: StrokePosition },
  unit: number,
) {
  const px = width * unit;
  const out = position === 'outside' ? px : position === 'center' ? px / 2 : 0;
  return {
    x: box.x - out,
    y: box.y - out,
    width: box.width + 2 * out,
    height: box.height + 2 * out,
  };
}

/** Effects of a kind from the lowest up, as they are drawn: they are listed with the upper first. */
export const upwards = <Effect>(effects: readonly Effect[] = []): Effect[] =>
  [...effects].reverse();

/** What several outside strokes cover together, on the shape: what casts the shadow and the glow. */
export function covered<D extends Levels>(
  alpha: Alpha<D>,
  strokes: readonly { outside: Alpha<D> | null }[],
): Alpha<D> {
  const outsides = strokes.flatMap(({ outside }) => outside ?? []);
  if (outsides.length < 2) return outsides[0] ?? alpha;
  const data = outsides[0].data.slice() as D;
  for (const { data: more } of outsides.slice(1)) {
    for (let p = 0; p < data.length; p++) {
      data[p] += (more[p] * (255 - data[p])) / 255;
    }
  }
  return { ...alpha, data };
}

/**
 * How far past what is drawn a style reaches, in pixels: what the worker
 * keeps around the drawn box.
 */
export function styleReach(style: LayerStyle, unit: number): number {
  const { dropShadow = [], outerGlow, stroke = [] } = style;
  // A blur fades out over about 1.5 times its size (three box blurs).
  const reach = Math.max(
    ...dropShadow.map((each) => (each.size * 1.5 + each.distance) * unit),
    // A low Range keeps the far fade, which reaches further.
    outerGlow
      ? outerGlow.size * ((outerGlow.range ?? 50) < 50 ? 2 : 1.5) * unit
      : 0,
    ...stroke.map((each) =>
      each.position === 'inside' ? 0 : each.width * unit,
    ),
    style.bevel && style.bevel.kind !== 'inner'
      ? (style.bevel.size + style.bevel.soften) * unit
      : 0,
  );
  // Inner effects need only the clear just around the shape; and the
  // edge's own pixel.
  return Math.ceil(reach) + 3;
}

const blendsOf = (effects: { blend: string }[] = []) =>
  effects.map(({ blend }) => blend);

/** One of the pictures a style is made of, drawn alone, and how it is laid there (`render/style.ts`). */
export type EffectPart = {
  effect: StyleEffect;
  /** Which of a bevel's two, or of a stroke's two sides. */
  part?: 'light' | 'shade' | 'inside';
  /** Under what is on the layer, on it, or over it all. */
  place: 'under' | 'on' | 'over';
  opacity: number;
  blend: string;
  /** Painted only where what is under it draws (`styleInside`). */
  inside?: true;
};

/** Whether any effect drawn over what is under the layer mixes other than normally. */
export function blendsUnder(style: LayerStyle): boolean {
  const faded = (style.fill ?? 100) < 100;
  const blends = [
    ...blendsOf(style.dropShadow),
    style.outerGlow?.blend,
    ...blendsOf(style.stroke),
    style.bevel?.highlightBlend,
    style.bevel?.shadowBlend,
    // A faded content's inside effects mix with what shows through it.
    ...(faded
      ? [
          ...blendsOf(style.innerShadow),
          style.innerGlow?.blend,
          style.satin?.blend,
          ...blendsOf(style.colorOverlay),
          ...blendsOf(style.gradientOverlay),
          style.patternOverlay?.blend,
        ]
      : []),
  ];
  return blends.some((blend) => blend !== undefined && blend !== 'source-over');
}
