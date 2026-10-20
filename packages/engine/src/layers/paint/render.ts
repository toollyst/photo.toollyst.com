import { strokeDabs } from '../../brush/dabs';
import { mixDabs, type Pickup } from '../../brush/mixer';
import {
  brushCover,
  dabsBox,
  layStroke,
  paintedStroke,
} from '../../brush/paint';
import { createCanvas } from '../../render/canvas';
import { paintStrokes } from '../../render/mask-shapes';
import { samplePicture } from '../../render/retouch';
import type { LayerRenderer } from '../define';
import type { paint } from './spec';

export const renderPaint: LayerRenderer<typeof paint.props> = (
  input,
  props,
  context,
) => {
  const { width, height } = input;
  const [canvas, ctx] = createCanvas(width, height);
  const { strokes } = props;
  if (!strokes.some((stroke) => stroke.brush)) {
    paintStrokes(ctx, strokes, width, height);
    return canvas;
  }
  // What a mixer brush reads under the layer, drawn once when one asks.
  let below:
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null = null;
  const under = () => {
    if (!below) {
      const [, drawn] = createCanvas(width, height);
      drawn.drawImage(samplePicture(input, 'all', context), 0, 0);
      below = drawn;
    }
    return below;
  };
  // A dirty mixer brush carries its paint from stroke to stroke.
  let carried: Pickup | null = null;
  // Plain strokes as lines, a run at a time; brush strokes dab by dab.
  let run: typeof strokes = [];
  strokes.forEach((stroke, index) => {
    if (!stroke.brush) {
      run.push(stroke);
      return;
    }
    if (run.length) paintStrokes(ctx, run, width, height);
    run = [];
    const { brush } = stroke;
    if (brush.mixer && !stroke.erase) {
      const dabs = strokeDabs(stroke, width, height, index + 1);
      const box = dabsBox(
        dabs,
        width,
        height,
        brushCover(brush, stroke).sampled,
      );
      if (!box) return;
      const image = ctx.getImageData(box.x, box.y, box.width, box.height);
      const picked = mixDabs(
        {
          ...box,
          layer: image.data,
          under: brush.sampleAll
            ? under().getImageData(box.x, box.y, box.width, box.height).data
            : null,
        },
        dabs,
        stroke,
        brush.dirty ? carried : null,
      );
      carried = picked ?? carried;
      ctx.putImageData(image, box.x, box.y);
      return;
    }
    const painted = paintedStroke(stroke, width, height, index + 1);
    if (!painted) return;
    const image = ctx.getImageData(
      painted.x,
      painted.y,
      painted.width,
      painted.height,
    );
    layStroke(
      image.data,
      painted.width,
      { ...painted, x: 0, y: 0 },
      brush.blend,
      stroke.erase,
    );
    ctx.putImageData(image, painted.x, painted.y);
  });
  if (run.length) paintStrokes(ctx, run, width, height);
  return canvas;
};
