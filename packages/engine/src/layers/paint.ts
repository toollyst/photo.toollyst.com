import { dashPattern, type Fill } from '../core/paint-geometry';

/*
 * Filled and outlined artwork (shapes, paths) painted on a canvas, as
 * `core/paint-geometry` works it out (SVG draws the same from there).
 */

type Ctx = OffscreenCanvasRenderingContext2D;

const stop = (color: string) =>
  color === 'transparent' ? 'rgba(0,0,0,0)' : color;

/** Fills the current path (or `path`) with `fill`, by `rule`. */
export function fillWith(
  ctx: Ctx,
  fill: Fill,
  rule: CanvasFillRule = 'nonzero',
  path?: Path2D,
) {
  if (fill.type === 'none') return;
  if (fill.type === 'color') {
    ctx.fillStyle = fill.color;
  } else {
    const gradient = ctx.createLinearGradient(
      fill.x1,
      fill.y1,
      fill.x2,
      fill.y2,
    );
    gradient.addColorStop(0, stop(fill.from));
    gradient.addColorStop(1, stop(fill.to));
    ctx.fillStyle = gradient;
  }
  if (path) ctx.fill(path, rule);
  else ctx.fill(rule);
}

/** Dashed or dotted lines `width` wide; solid sets nothing. */
export function dashes(ctx: Ctx, dash: string, width: number) {
  const pattern = dashPattern(dash, width);
  if (pattern.dashes) ctx.setLineDash(pattern.dashes);
  if (pattern.round) ctx.lineCap = 'round';
}
