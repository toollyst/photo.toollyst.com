/*
 * How filled and outlined artwork paints, for the layers that draw it
 * (shapes, paths): a gradient across a box, and dashed or dotted lines.
 */

type Ctx = OffscreenCanvasRenderingContext2D;

const stop = (color: string) =>
  color === 'transparent' ? 'rgba(0,0,0,0)' : color;

/** A gradient across a w×h box centred on 0,0, at `angle` degrees (0: left to right). */
export function gradientFill(
  ctx: Ctx,
  w: number,
  h: number,
  angle: number,
  from: string,
  to: string,
) {
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // Far enough each way to reach the box's corners.
  const reach = Math.abs((w / 2) * cos) + Math.abs((h / 2) * sin);
  const gradient = ctx.createLinearGradient(
    -reach * cos,
    -reach * sin,
    reach * cos,
    reach * sin,
  );
  gradient.addColorStop(0, stop(from));
  gradient.addColorStop(1, stop(to));
  return gradient;
}

/** Dashed or dotted lines `width` wide; solid sets nothing. */
export function dashes(ctx: Ctx, dash: string, width: number) {
  if (dash === 'dashed') ctx.setLineDash([width * 3, width * 2]);
  else if (dash === 'dotted') {
    // Round caps on near-zero dashes draw dots.
    ctx.setLineDash([0.001, width * 2]);
    ctx.lineCap = 'round';
  }
}
