import type { GradientField } from '../core/paint/gradient-field';
import { mixedStops } from '../core/paint/gradient-mix';
import { lineToEdge } from '../core/paint/paint-geometry';
import type { GradientStyle, PatternLook } from '../layers/style';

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
 * it is painted on), as Photoshop lays it: from the box's middle (moved)
 * along the angle to where the box ends, times the scale.
 */
export function styleGradientField(
  box: Box,
  gradient: Pick<GradientStyle, 'style' | 'angle' | 'scale' | 'x' | 'y'>,
): GradientField {
  const scale = gradient.scale / 100;
  const radians = (gradient.angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = -Math.sin(radians);
  return {
    shape: gradient.style,
    cx: box.x + box.width * (0.5 + (gradient.x ?? 0) / 100),
    cy: box.y + box.height * (0.5 + (gradient.y ?? 0) / 100),
    direction: Math.atan2(dy, dx),
    length: lineToEdge(box.width, box.height, radians) * scale,
  };
}

/** A style gradient's colors along it, those its way of mixing goes through with them. */
export const styleStops = (
  gradient: Pick<GradientStyle, 'from' | 'to' | 'stops' | 'between'>,
) =>
  mixedStops(
    gradient.stops ?? [
      { at: 0, color: gradient.from },
      { at: 1, color: gradient.to },
    ],
    gradient.between ?? 'plain',
  );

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

/** A picture a pattern repeats: how large it is, however it is kept. */
type Tile = { width: number; height: number };

/**
 * How an effect's pattern lies on a part of the picture that starts at
 * `at`: one repeat's width in pixels (`unit`: 1 % of the picture's shorter
 * side), its angle and where a repeat starts, from the picture's corner so
 * that it stays put as the layer moves.
 */
export function patternLay(
  look: PatternLook,
  unit: number,
  at: { x: number; y: number },
  tile?: Tile,
) {
  const side = patternSide(look, unit);
  const down = tile ? (side * tile.height) / tile.width : side;
  return {
    side,
    angle: look.angle ?? 0,
    origin: {
      x: ((look.x ?? 0) / 100) * side - at.x,
      y: ((look.y ?? 0) / 100) * down - at.y,
    },
  };
}

/** One repeat's width, in pixels. */
export const patternSide = (look: PatternLook, unit: number) =>
  Math.max(0.5, look.size * unit);
