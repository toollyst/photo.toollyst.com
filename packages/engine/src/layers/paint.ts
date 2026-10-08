import {
  dashPattern,
  type Fill,
  type GradientStop,
} from '../core/paint-geometry';

/*
 * Filled and outlined artwork (shapes, paths) painted on a canvas, as
 * `core/paint-geometry` works it out (SVG draws the same from there).
 */

type Ctx = OffscreenCanvasRenderingContext2D;

const stop = (color: string) =>
  color === 'transparent' ? 'rgba(0,0,0,0)' : color;

/** A gradient through its colors, in order along it (0–1). */
export function withStops(
  gradient: CanvasGradient,
  stops: readonly GradientStop[],
) {
  for (const each of stops) gradient.addColorStop(each.at, stop(each.color));
  return gradient;
}

/** Fills the current path with `fill`, by `rule`. */
export function fillWith(
  ctx: Ctx,
  fill: Fill,
  rule: CanvasFillRule = 'nonzero',
) {
  if (fill.type === 'none') return;
  ctx.save();
  if (fill.type === 'color') ctx.fillStyle = fill.color;
  else if (fill.type === 'linear') {
    ctx.fillStyle = withStops(
      ctx.createLinearGradient(fill.x1, fill.y1, fill.x2, fill.y2),
      fill.stops,
    );
  } else {
    // A circle of radius 1 stretched to the ellipse: the path, traced
    // already, stays where it is while the fill is scaled.
    ctx.scale(Math.max(fill.rx, 1e-3), Math.max(fill.ry, 1e-3));
    ctx.fillStyle = withStops(
      ctx.createRadialGradient(0, 0, 0, 0, 0, 1),
      fill.stops,
    );
  }
  ctx.fill(rule);
  ctx.restore();
}

/** Dashed or dotted lines `width` wide; solid sets nothing. */
export function dashes(ctx: Ctx, dash: string, width: number) {
  const pattern = dashPattern(dash, width);
  if (pattern.dashes) ctx.setLineDash(pattern.dashes);
  if (pattern.round) ctx.lineCap = 'round';
}
