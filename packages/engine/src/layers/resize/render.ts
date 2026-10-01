import type { Size } from '../../core/types';
import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { type ResizeProps, type resize, resizeTarget } from './spec';

type Source = ImageBitmap | OffscreenCanvas;
type Box = { x: number; y: number; width: number; height: number };

/**
 * Draws `area` of the source into a `width`×`height` canvas. Large reductions
 * halve in steps first, which keeps fine detail from aliasing.
 */
function scaleArea(
  source: Source,
  area: Box,
  width: number,
  height: number,
  smoothing: string,
): OffscreenCanvas {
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
    return scaleArea(input, full, target.width, target.height, props.smoothing);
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
    return scaleArea(input, area, target.width, target.height, props.smoothing);
  }

  // contain: scale to fit, then centre on the padding color.
  const scale = Math.min(
    target.width / input.width,
    target.height / input.height,
  );
  const w = Math.max(1, Math.round(input.width * scale));
  const h = Math.max(1, Math.round(input.height * scale));
  const scaled = scaleArea(input, full, w, h, props.smoothing);
  const [canvas, context] = createCanvas(target.width, target.height);
  fillBackground(context, props.background);
  context.drawImage(
    scaled,
    Math.round((target.width - w) / 2),
    Math.round((target.height - h) / 2),
  );
  return canvas;
};
