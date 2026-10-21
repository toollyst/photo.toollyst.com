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
    scale: prop.number({
      label: 'Scale',
      default: 50,
      min: 1,
      max: 400,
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
