import { placementBox } from '../../core/geometry';
import { placeContext } from '../../core/placement';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { dashes, gradientFill } from '../paint';
import { traceShape } from './geometry';
import type { shape } from './spec';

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

  placeContext(ctx, props.placement, input);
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
  traceShape(ctx, props, w, h, corner);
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
