import { placementBox } from '../../core/geometry';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { shape } from './spec';

type Ctx = OffscreenCanvasRenderingContext2D;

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

/** A gradient across the box at `angle` degrees (0: left to right). */
function gradientFill(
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
  gradient.addColorStop(0, from === 'transparent' ? 'rgba(0,0,0,0)' : from);
  gradient.addColorStop(1, to === 'transparent' ? 'rgba(0,0,0,0)' : to);
  return gradient;
}

function dashes(ctx: Ctx, dash: string, width: number) {
  if (dash === 'dashed') ctx.setLineDash([width * 3, width * 2]);
  else if (dash === 'dotted') {
    // Round caps on near-zero dashes draw dots.
    ctx.setLineDash([0.001, width * 2]);
    ctx.lineCap = 'round';
  }
}

export const renderShape: LayerRenderer<typeof shape.props> = (
  input,
  props,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  const box = placementBox(props.placement, input);
  const w = box.width;
  const h = box.height;
  // Sizes in % of the shorter side, so previews match the full-size result.
  const line = (props.strokeWidth / 100) * Math.min(input.width, input.height);
  const corner = (props.radius / 100) * Math.min(w, h);

  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.angle);
  ctx.beginPath();
  if (props.shape === 'line') {
    // Across the middle of the box; at least a hairline so it shows.
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(w / 2, 0);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(line, 1);
    dashes(ctx, props.dash, ctx.lineWidth);
    ctx.strokeStyle = props.stroke;
    ctx.stroke();
    return canvas;
  }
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
  const fill =
    props.fillStyle === 'gradient'
      ? gradientFill(ctx, w, h, props.fillAngle, props.fill, props.fillEnd)
      : props.fill;
  if (fill !== 'transparent') {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (line > 0) {
    ctx.lineWidth = line;
    ctx.lineJoin = 'round';
    dashes(ctx, props.dash, line);
    ctx.strokeStyle = props.stroke;
    ctx.stroke();
  }
  return canvas;
};
