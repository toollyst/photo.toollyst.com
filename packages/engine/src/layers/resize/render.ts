import {
  RESAMPLE_METHODS,
  type ResampleMethod,
  resamplePixels,
} from '../../core/resample-filter';
import type { Size } from '../../core/types';
import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { type ResizeProps, type resize, resizeTarget } from './spec';

type Source = ImageBitmap | OffscreenCanvas;
type Box = { x: number; y: number; width: number; height: number };

/**
 * The filter `smoothing` names (Automatic: Preserve Details when enlarging,
 * Bicubic Sharper when reducing); null for the canvas's own smoothing.
 */
function filterOf(
  smoothing: string,
  area: Box,
  width: number,
  height: number,
): ResampleMethod | null {
  if (smoothing === 'automatic') {
    return width * height > area.width * area.height
      ? 'preserve-details'
      : 'bicubic-sharper';
  }
  return (RESAMPLE_METHODS as readonly string[]).includes(smoothing)
    ? (smoothing as ResampleMethod)
    : null;
}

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
  const [canvas, context] = createCanvas(made.width, made.height);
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
  const filter = filterOf(smoothing, area, width, height);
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

/** The target for this input. Pixel sizes are for the full-size image, so a preview scales them. */
function targetOf(input: Size, props: ResizeProps, scale: number) {
  if (scale === 1) return resizeTarget(input, props);
  const full = resizeTarget(
    { width: input.width / scale, height: input.height / scale },
    props,
  );
  return (
    full && {
      width: Math.max(1, Math.round(full.width * scale)),
      height: Math.max(1, Math.round(full.height * scale)),
    }
  );
}

export const renderResize: LayerRenderer<typeof resize.props> = (
  input,
  props,
  { scale: pixelScale },
) => {
  const target = targetOf(input, props, pixelScale);
  if (!target) return input;
  const full = { x: 0, y: 0, width: input.width, height: input.height };
  if (props.mode !== 'exact' || props.fill === 'stretch') {
    return scaleArea(
      input,
      full,
      target.width,
      target.height,
      props.smoothing,
      props.reduceNoise,
    );
  }

  const inputRatio = input.width / input.height;
  const targetRatio = target.width / target.height;

  if (props.fill === 'cover') {
    const area =
      inputRatio > targetRatio
        ? {
            width: input.height * targetRatio,
            height: input.height,
            x: (input.width - input.height * targetRatio) / 2,
            y: 0,
          }
        : {
            width: input.width,
            height: input.width / targetRatio,
            x: 0,
            y: (input.height - input.width / targetRatio) / 2,
          };
    return scaleArea(
      input,
      area,
      target.width,
      target.height,
      props.smoothing,
      props.reduceNoise,
    );
  }

  // contain: scale to fit, then centre on the padding color.
  const scale = Math.min(
    target.width / input.width,
    target.height / input.height,
  );
  const w = Math.max(1, Math.round(input.width * scale));
  const h = Math.max(1, Math.round(input.height * scale));
  const scaled = scaleArea(
    input,
    full,
    w,
    h,
    props.smoothing,
    props.reduceNoise,
  );
  const [canvas, context] = createCanvas(target.width, target.height);
  fillBackground(context, props.background);
  context.drawImage(
    scaled,
    Math.round((target.width - w) / 2),
    Math.round((target.height - h) / 2),
  );
  return canvas;
};
