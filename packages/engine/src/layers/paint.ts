import type { Fill, GradientStop } from '../core/paint-geometry';
import { MITER_LIMIT } from '../core/stroke-style';
import { createCanvas } from '../render/canvas';
import type { VectorMark, VectorStroke, VectorTracer } from './vector';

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

/** Sets how a stroke `width` pixels wide draws: its color, dashes, ends and corners. */
function strokeStyle(ctx: Ctx, stroke: VectorStroke, width: number) {
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = width;
  ctx.setLineDash(stroke.dashes ?? []);
  ctx.lineCap = stroke.cap ?? 'butt';
  ctx.lineJoin = stroke.join ?? 'miter';
  ctx.miterLimit = stroke.miterLimit ?? MITER_LIMIT;
}

/**
 * Strokes the path `trace` draws (the current path already), as `stroke`
 * says. Inside a closed one: twice as wide, clipped to its fill. Outside:
 * twice as wide on a canvas of its own, its fill taken out, then laid on.
 */
export function strokeWith(
  ctx: Ctx,
  stroke: VectorStroke,
  trace: (to: VectorTracer) => void,
  rule: CanvasFillRule = 'nonzero',
) {
  ctx.save();
  if (!stroke.align) {
    strokeStyle(ctx, stroke, stroke.width);
    ctx.stroke();
  } else if (stroke.align === 'inside') {
    ctx.clip(rule);
    strokeStyle(ctx, stroke, stroke.width * 2);
    ctx.stroke();
  } else {
    const [layer, own] = createCanvas(ctx.canvas.width, ctx.canvas.height);
    own.setTransform(ctx.getTransform());
    own.beginPath();
    trace(own);
    strokeStyle(own, stroke, stroke.width * 2);
    own.stroke();
    own.globalCompositeOperation = 'destination-out';
    own.fill(rule);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
  }
  ctx.restore();
}

/** One mark of a layer's vectors (`VectorMark`) on the canvas: filled, then outlined. */
export function paintMark(ctx: Ctx, mark: VectorMark) {
  const rule = mark.fillRule ?? 'nonzero';
  ctx.beginPath();
  mark.trace(ctx);
  fillWith(ctx, mark.fill, rule);
  if (mark.stroke) strokeWith(ctx, mark.stroke, mark.trace, rule);
}
