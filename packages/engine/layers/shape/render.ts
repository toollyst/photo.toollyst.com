import { placementBox } from '../../core/geometry';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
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

  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.angle);
  ctx.beginPath();
  if (props.shape === 'line') {
    // Across the middle of the box; at least a hairline so it shows.
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(w / 2, 0);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(line, 1);
    ctx.strokeStyle = props.stroke;
    ctx.stroke();
    return canvas;
  }
  if (props.shape === 'ellipse') {
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.roundRect(-w / 2, -h / 2, w, h, (props.radius / 100) * Math.min(w, h));
  }
  if (props.fill !== 'transparent') {
    ctx.fillStyle = props.fill;
    ctx.fill();
  }
  if (line > 0) {
    ctx.lineWidth = line;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = props.stroke;
    ctx.stroke();
  }
  return canvas;
};
