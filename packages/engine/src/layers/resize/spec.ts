import {
  RESAMPLE_METHODS,
  type ResampleMethod,
} from '../../core/pixels/resample-filter';
import type { Size } from '../../core/types';
import { type PropsOf, prop } from '../../schema';
import { defineLayer } from '../define';

const is =
  (...modes: string[]) =>
  (values: Record<string, unknown>) =>
    modes.includes(values.mode as string);

export const resize = defineLayer({
  kind: 'resize',
  label: 'Resize',
  description: 'Changes the image size in pixels.',
  role: 'geometry',
  props: {
    mode: prop.select({
      label: 'Resize by',
      default: 'scale',
      options: [
        { value: 'scale', label: 'Percentage' },
        { value: 'width', label: 'Width' },
        { value: 'height', label: 'Height' },
        { value: 'longest', label: 'Longest side' },
        { value: 'fit', label: 'Fit inside a box' },
        { value: 'exact', label: 'Exact size' },
      ],
    }),
    // Any percentage, as Photoshop's Image Size (RT-139; was 1–400%): what
    // is larger than a canvas makes yet says so when it is drawn (G11).
    scale: prop.number({
      label: 'Scale',
      default: 50,
      min: 0.001,
      max: Number.POSITIVE_INFINITY,
      sliderMin: 1,
      sliderMax: 400,
      unit: '%',
      slider: true,
      visible: is('scale'),
    }),
    width: prop.number({
      label: 'Width',
      default: 1080,
      min: 1,
      max: 16384,
      unit: 'px',
      visible: is('width', 'fit', 'exact'),
    }),
    height: prop.number({
      label: 'Height',
      default: 1080,
      min: 1,
      max: 16384,
      unit: 'px',
      visible: is('height', 'fit', 'exact'),
    }),
    longest: prop.number({
      label: 'Longest side',
      default: 2048,
      min: 1,
      max: 16384,
      unit: 'px',
      visible: is('longest'),
    }),
    fill: prop.select({
      label: 'Fill',
      hint: 'What happens when the photo has a different shape from the size.',
      default: 'cover',
      options: [
        { value: 'cover', label: 'Fill and crop' },
        { value: 'contain', label: 'Fit with padding' },
        { value: 'stretch', label: 'Stretch' },
      ],
      visible: is('exact'),
    }),
    background: prop.color({
      label: 'Padding color',
      default: '#ffffff',
      alpha: true,
      visible: (values) => values.mode === 'exact' && values.fill === 'contain',
    }),
    enlarge: prop.boolean({
      label: 'Allow enlarging',
      hint: 'When off, photos smaller than the size are left as they are.',
      default: true,
      visible: (values) => values.mode !== 'scale',
    }),
    smoothing: prop.select({
      label: 'Resampling',
      hint: 'How the new pixels are made. Automatic is Preserve Details when enlarging and Bicubic Sharper when reducing, as Photoshop’s Image Size does.',
      default: 'high',
      options: [
        { value: 'high', label: 'Smooth' },
        { value: 'medium', label: 'Balanced' },
        { value: 'low', label: 'Fast' },
        { value: 'pixelated', label: 'Pixelated' },
        { value: 'automatic', label: 'Automatic' },
        { value: 'preserve-details', label: 'Preserve Details (enlargement)' },
        { value: 'bicubic-smoother', label: 'Bicubic Smoother (enlargement)' },
        { value: 'bicubic-sharper', label: 'Bicubic Sharper (reduction)' },
        { value: 'bicubic', label: 'Bicubic (smooth gradients)' },
        { value: 'bilinear', label: 'Bilinear' },
        { value: 'nearest', label: 'Nearest Neighbor (hard edges)' },
      ],
    }),
    reduceNoise: prop.number({
      label: 'Reduce Noise',
      hint: 'Preserve Details: less of the edges’ contrast, where an enlargement would make noise grow.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) =>
        values.smoothing === 'preserve-details' ||
        values.smoothing === 'automatic',
    }),
  },
  // With Contain the canvas is the size asked too.
  size: (input, values): Size | null =>
    resizeTarget(input, values) ?? { width: input.width, height: input.height },
});

export type ResizeProps = PropsOf<typeof resize.props>;

/** The output size. `null` when the input is kept as it is. */
export function resizeTarget(input: Size, props: ResizeProps): Size | null {
  const { width: w, height: h } = input;
  let scale: number;
  switch (props.mode) {
    case 'scale':
      scale = props.scale / 100;
      break;
    case 'width':
      scale = props.width / w;
      break;
    case 'height':
      scale = props.height / h;
      break;
    case 'longest':
      scale = props.longest / Math.max(w, h);
      break;
    case 'fit':
      scale = Math.min(props.width / w, props.height / h);
      break;
    case 'exact': {
      const grows = props.width > w || props.height > h;
      if (!props.enlarge && grows) return null;
      return { width: props.width, height: props.height };
    }
  }
  if (!props.enlarge && props.mode !== 'scale' && scale > 1) return null;
  const size = {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
  return size.width === w && size.height === h ? null : size;
}

/** The target for this input; pixel sizes are the full-size image's, so a preview (`scale` below 1) scales them. */
export function resizeTargetAt(
  input: Size,
  props: ResizeProps,
  scale: number,
): Size | null {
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

type Box = { x: number; y: number; width: number; height: number };

/**
 * How a resize makes `target` of `input`: the part of the input (`area`,
 * pixels) scaled to `width` × `height`, and with Contain the canvas that
 * part is centered on (`canvas`: its size and where the part goes).
 */
export type ResizePlan = {
  area: Box;
  width: number;
  height: number;
  canvas?: Box;
};

export function resizePlan(
  input: Size,
  target: Size,
  props: ResizeProps,
): ResizePlan {
  const full = { x: 0, y: 0, width: input.width, height: input.height };
  if (props.mode !== 'exact' || props.fill === 'stretch') {
    return { area: full, ...target };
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
    return { area, ...target };
  }
  // Contain: scaled to fit, then centered on the padding color.
  const scale = Math.min(
    target.width / input.width,
    target.height / input.height,
  );
  const width = Math.max(1, Math.round(input.width * scale));
  const height = Math.max(1, Math.round(input.height * scale));
  return {
    area: full,
    width,
    height,
    canvas: {
      ...target,
      x: Math.round((target.width - width) / 2),
      y: Math.round((target.height - height) / 2),
    },
  };
}

/**
 * The filter the canvas's own smoothing stands for on the GPU, which the
 * 8-bit engine leaves to the browser: Smooth is Bicubic (Catmull-Rom, as
 * a canvas's high-quality drawing reads), Balanced and Fast Bilinear.
 */
export const SMOOTHING_FILTERS: Record<string, ResampleMethod> = {
  high: 'bicubic',
  medium: 'bilinear',
  low: 'bilinear',
};

/**
 * The filter `smoothing` names for making `area` `width` × `height`
 * (Automatic: Preserve Details when enlarging, Bicubic Sharper when
 * reducing); null for the canvas's own smoothing.
 */
export function resizeFilter(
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
