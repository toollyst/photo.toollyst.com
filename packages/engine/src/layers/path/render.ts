import { placementBox } from '../../core/geometry';
import { placeContext } from '../../core/placement';
import { tracePath } from '../../core/vector-path';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { dashes, gradientFill } from '../paint';
import type { path } from './spec';

/** An overlay: the path in its box, turned with it, filled and outlined. */
export const renderPath: LayerRenderer<typeof path.props> = (input, props) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  const box = placementBox(props.placement, input);
  const w = box.width;
  const h = box.height;
  const line = (props.strokeWidth / 100) * Math.min(input.width, input.height);

  placeContext(ctx, props.placement, input);
  const shape = new Path2D();
  // 0–1 in the box to pixels around its centre.
  tracePath(shape, props.path, (point) => ({
    x: (point.x - 0.5) * w,
    y: (point.y - 0.5) * h,
  }));
  const fill =
    props.fillStyle === 'gradient'
      ? gradientFill(ctx, w, h, props.fillAngle, props.fill, props.fillEnd)
      : props.fill;
  // Only closed shapes fill; an open line is drawn by its outline.
  const closed = props.path.some((subpath) => subpath.closed);
  if (closed && fill !== 'transparent') {
    ctx.fillStyle = fill;
    ctx.fill(shape, props.fillRule === 'nonzero' ? 'nonzero' : 'evenodd');
  }
  if (line > 0) {
    ctx.lineWidth = line;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    dashes(ctx, props.dash, line);
    ctx.strokeStyle = props.stroke;
    ctx.stroke(shape);
  }
  return canvas;
};
