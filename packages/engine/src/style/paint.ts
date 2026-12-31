import type { GradientField } from '../core/paint/gradient-field';
import type { GradientStyle } from '../layers/style';

/*
 * Where a layer style's paints fall, as numbers: a gradient overlay's (or
 * a gradient stroke's) field over what is drawn, and a pattern's place in
 * the picture. The canvas (`render/style.ts`), the GPU
 * (`render/gpu/style.ts`) and the exact result the GPU is measured against
 * all paint from these. Plain arithmetic.
 */

type Box = { x: number; y: number; width: number; height: number };

/**
 * A style gradient's field over `box` (what is drawn, in pixels of what
 * it is painted on): from the box's middle along the angle, long enough
 * to cross the box (linear, reflected) or to its corners (radial, angle,
 * diamond), times the scale.
 */
export function styleGradientField(
  box: Box,
  gradient: Pick<GradientStyle, 'style' | 'angle' | 'scale'>,
): GradientField {
  const scale = gradient.scale / 100;
  const radians = (gradient.angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = -Math.sin(radians);
  const diagonal = Math.hypot(box.width, box.height) / 2;
  const half =
    ((Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2) * scale;
  return {
    shape: gradient.style,
    cx: box.x + box.width / 2,
    cy: box.y + box.height / 2,
    direction: Math.atan2(dy, dx),
    length:
      gradient.style === 'linear' || gradient.style === 'reflected'
        ? half
        : diagonal * scale,
  };
}

/**
 * Where a pixel's place (x, y) falls on a repeating tile `tileWidth`
 * pixels wide, painted `side` pixels a repeat, turned `angle` degrees
 * clockwise about `origin` (a canvas pattern's transform, undone): the
 * tile's (u, v) = (a·x + c·y + e, b·x + d·y + f), in its pixels.
 */
export function patternPlace(
  side: number,
  angle: number,
  origin: { x: number; y: number },
  tileWidth: number,
): { a: number; b: number; c: number; d: number; e: number; f: number } {
  const k = tileWidth / side;
  const radians = (angle * Math.PI) / 180;
  const cos = Math.cos(radians) * k;
  const sin = Math.sin(radians) * k;
  return {
    a: cos,
    b: -sin,
    c: sin,
    d: cos,
    e: -(cos * origin.x + sin * origin.y),
    f: sin * origin.x - cos * origin.y,
  };
}
