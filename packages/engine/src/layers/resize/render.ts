import {
  type ResampleMethod,
  resamplePixels,
} from '../../core/pixels/resample-filter';
import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { type resize, resizeFilter, resizePlan, resizeTargetAt } from './spec';

type Source = ImageBitmap | OffscreenCanvas;
type Box = { x: number; y: number; width: number; height: number };

/** `area` of the source made `width`×`height` by a resampling filter. */
function filterArea(
  source: Source,
  area: Box,
  width: number,
  height: number,
  method: ResampleMethod,
  reduceNoise: number,
): OffscreenCanvas {
  const w = Math.max(1, Math.round(area.width));
  const h = Math.max(1, Math.round(area.height));
  // The new canvas first: a size past what a canvas makes says so here,
  // before the filter holds that many pixels.
  const [canvas, context] = createCanvas(width, height);
  const [from, fromContext] = createCanvas(w, h);
  fromContext.drawImage(
    source,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    w,
    h,
  );
  const made = resamplePixels(
    { data: fromContext.getImageData(0, 0, w, h).data, width: w, height: h },
    width,
    height,
    method,
    reduceNoise,
  );
  from.width = 0;
  context.putImageData(
    new ImageData(
      made.data as Uint8ClampedArray<ArrayBuffer>,
      made.width,
      made.height,
    ),
    0,
    0,
  );
  return canvas;
}

/**
 * Draws `area` of the source into a `width`×`height` canvas: through a
 * resampling filter (Photoshop's), or the canvas's smoothing, where large
 * reductions halve in steps first, which keeps fine detail from aliasing.
 */
function scaleArea(
  source: Source,
  area: Box,
  width: number,
  height: number,
  smoothing: string,
  reduceNoise = 0,
): OffscreenCanvas {
  const filter = resizeFilter(smoothing, area, width, height);
  if (filter) {
    return filterArea(source, area, width, height, filter, reduceNoise);
  }
  let current: Source = source;
  let box = area;
  if (smoothing !== 'pixelated') {
    while (box.width / 2 >= width * 1.5 && box.height / 2 >= height * 1.5) {
      const [half, context] = createCanvas(box.width / 2, box.height / 2);
      context.drawImage(
        current,
        box.x,
        box.y,
        box.width,
        box.height,
        0,
        0,
        half.width,
        half.height,
      );
      current = half;
      box = { x: 0, y: 0, width: half.width, height: half.height };
    }
  }
  const [canvas, context] = createCanvas(width, height);
  context.imageSmoothingEnabled = smoothing !== 'pixelated';
  if (smoothing !== 'pixelated') {
    context.imageSmoothingQuality = smoothing as ImageSmoothingQuality;
  }
  context.drawImage(
    current,
    box.x,
    box.y,
    box.width,
    box.height,
    0,
    0,
    width,
    height,
  );
  return canvas;
}

export const renderResize: LayerRenderer<typeof resize.props> = (
  input,
  props,
  { scale },
) => {
  const target = resizeTargetAt(input, props, scale);
  if (!target) return input;
  const plan = resizePlan(input, target, props);
  const scaled = scaleArea(
    input,
    plan.area,
    plan.width,
    plan.height,
    props.smoothing,
    props.reduceNoise,
  );
  if (!plan.canvas) return scaled;
  const [canvas, context] = createCanvas(plan.canvas.width, plan.canvas.height);
  fillBackground(context, props.background);
  context.drawImage(scaled, plan.canvas.x, plan.canvas.y);
  return canvas;
};
