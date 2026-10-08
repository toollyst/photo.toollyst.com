/*
 * Where a shape's outline runs, around 0,0 in a w×h box: drawn by the
 * renderer on a canvas and written by SVG export, through the same calls.
 */

/** What a canvas context, a Path2D and the SVG path writer all can do. */
export type ShapeTracer = {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void;
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rotation: number,
    start: number,
    end: number,
  ): void;
  roundRect(x: number, y: number, w: number, h: number, r: number): void;
  closePath(): void;
};

type Ctx = ShapeTracer;

/** Points around the box's ellipse, from the top, clockwise. */
function around(
  ctx: Ctx,
  count: number,
  w: number,
  h: number,
  radius: (index: number) => number,
) {
  for (let index = 0; index < count; index++) {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
    const r = radius(index);
    const x = Math.cos(angle) * (w / 2) * r;
    const y = Math.sin(angle) * (h / 2) * r;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** A speech bubble: a rounded body over a tail at the lower left. */
function bubble(ctx: Ctx, w: number, h: number, corner: number) {
  const body = h * 0.78;
  const left = -w / 2;
  const top = -h / 2;
  const right = w / 2;
  const bottom = top + body;
  const r = Math.min(corner, body / 2, w / 2);
  const tailLeft = left + w * 0.18;
  const tailRight = left + w * 0.38;
  ctx.moveTo(left + r, top);
  ctx.arcTo(right, top, right, bottom, r);
  ctx.arcTo(right, bottom, left, bottom, r);
  ctx.lineTo(tailRight, bottom);
  ctx.lineTo(left + w * 0.12, h / 2);
  ctx.lineTo(tailLeft, bottom);
  ctx.arcTo(left, bottom, left, top, r);
  ctx.arcTo(left, top, right, top, r);
  ctx.closePath();
}

/** An arrow pointing right across the box; the box's rotation turns it. */
function arrow(ctx: Ctx, w: number, h: number) {
  const head = Math.min(w * 0.45, h);
  const shaft = h * 0.2;
  const neck = w / 2 - head;
  ctx.moveTo(-w / 2, -shaft);
  ctx.lineTo(neck, -shaft);
  ctx.lineTo(neck, -h / 2);
  ctx.lineTo(w / 2, 0);
  ctx.lineTo(neck, h / 2);
  ctx.lineTo(neck, shaft);
  ctx.lineTo(-w / 2, shaft);
  ctx.closePath();
}

/** The outline of a filled shape (not a line), in a w×h box around 0,0. */
export function traceShape(
  ctx: ShapeTracer,
  props: { shape: string; points: number; depth: number },
  w: number,
  h: number,
  corner: number,
) {
  switch (props.shape) {
    case 'ellipse':
      ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case 'polygon':
      around(ctx, props.points, w, h, () => 1);
      break;
    case 'star':
      around(ctx, props.points * 2, w, h, (index) =>
        index % 2 ? 1 - props.depth / 100 : 1,
      );
      break;
    case 'arrow':
      arrow(ctx, w, h);
      break;
    case 'bubble':
      bubble(ctx, w, h, corner);
      break;
    default:
      ctx.roundRect(-w / 2, -h / 2, w, h, corner);
  }
}
