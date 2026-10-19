import { layStroke, paintedStroke } from '../../brush/paint';
import { createCanvas } from '../../render/canvas';
import { paintStrokes } from '../../render/mask';
import type { LayerRenderer } from '../define';
import type { paint } from './spec';

export const renderPaint: LayerRenderer<typeof paint.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  const { strokes } = props;
  if (!strokes.some((stroke) => stroke.brush)) {
    paintStrokes(context, strokes, width, height);
    return canvas;
  }
  // Plain strokes as lines, a run at a time; brush strokes dab by dab.
  let run: typeof strokes = [];
  strokes.forEach((stroke, index) => {
    if (!stroke.brush) {
      run.push(stroke);
      return;
    }
    if (run.length) paintStrokes(context, run, width, height);
    run = [];
    const painted = paintedStroke(stroke, width, height, index + 1);
    if (!painted) return;
    const image = context.getImageData(
      painted.x,
      painted.y,
      painted.width,
      painted.height,
    );
    layStroke(
      image.data,
      painted.width,
      { ...painted, x: 0, y: 0 },
      stroke.brush.blend,
      stroke.erase,
    );
    context.putImageData(image, painted.x, painted.y);
  });
  if (run.length) paintStrokes(context, run, width, height);
  return canvas;
};
