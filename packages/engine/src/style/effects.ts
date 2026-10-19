import type {
  GlowStyle,
  LayerStyle,
  ShadowStyle,
  StrokePosition,
} from '../layers/style';
import { type Alpha, blur, grow, invert, shift, shrink } from './alpha';

/*
 * Where each layer style effect shows, as alpha from what the layer draws
 * (Photoshop's model): plain arithmetic, the worker colors and stacks them
 * (`render/style.ts`). Lengths come in % of the picture's shorter side and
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
function cast(
  alpha: Alpha,
  effect: Pick<ShadowStyle, 'size' | 'spread'> &
    Partial<Pick<ShadowStyle, 'angle' | 'distance'>>,
  unit: number,
  fill: number,
): Alpha {
  const size = effect.size * unit;
  const solid = (size * effect.spread) / 100;
  // A Gaussian fades out at about two sigmas: the size is where it ends.
  const soft = blur(grow(alpha, solid), (size - solid) / 2);
  if (!effect.distance) return soft;
  const { dx, dy } = lightOffset(effect.angle ?? 0, effect.distance * unit);
  return shift(soft, dx, dy, fill);
}

/** A drop shadow under what `alpha` draws. */
export const dropShadowMask = (
  alpha: Alpha,
  shadow: ShadowStyle,
  unit: number,
) => cast(alpha, shadow, unit, 0);

/** An outer glow around what `alpha` draws. */
export const outerGlowMask = (
  alpha: Alpha,
  { size, spread }: GlowStyle,
  unit: number,
) => cast(alpha, { size, spread }, unit, 0);

/**
 * An inner shadow: the clear around the shape, cast inward. Shown only
 * where the shape is (the worker draws it on the shape).
 */
export const innerShadowMask = (
  alpha: Alpha,
  shadow: ShadowStyle,
  unit: number,
) => cast(invert(alpha), shadow, unit, 255);

/** An inner glow from the edges inward, shown only where the shape is. */
export const innerGlowMask = (
  alpha: Alpha,
  { size, spread }: GlowStyle,
  unit: number,
) => cast(invert(alpha), { size, spread }, unit, 255);

/**
 * A stroke `width` long: `outside` drawn under the shape (the shape grown),
 * `inside` drawn on the shape (all of it but the shape shrunk). Center
 * strokes take half of each.
 */
export function strokeMasks(
  alpha: Alpha,
  width: number,
  position: StrokePosition,
  unit: number,
): { outside: Alpha | null; inside: Alpha | null } {
  const px = width * unit;
  const out = position === 'outside' ? px : position === 'center' ? px / 2 : 0;
  const into = position === 'inside' ? px : position === 'center' ? px / 2 : 0;
  return {
    outside: out > 0 ? grow(alpha, out) : null,
    inside: into > 0 ? invert(shrink(alpha, into)) : null,
  };
}

/**
 * How far past what is drawn a style reaches, in pixels: what the worker
 * keeps around the drawn box.
 */
export function styleReach(style: LayerStyle, unit: number): number {
  const { dropShadow, outerGlow, stroke } = style;
  // A blur fades out over about 1.5 times its size (three box blurs).
  const reach = Math.max(
    dropShadow ? (dropShadow.size * 1.5 + dropShadow.distance) * unit : 0,
    outerGlow ? outerGlow.size * 1.5 * unit : 0,
    stroke && stroke.position !== 'inside' ? stroke.width * unit : 0,
    style.bevel && style.bevel.kind !== 'inner'
      ? (style.bevel.size + style.bevel.soften) * unit
      : 0,
  );
  // Inner effects need only the clear just around the shape; and the
  // edge's own pixel.
  return Math.ceil(reach) + 3;
}
