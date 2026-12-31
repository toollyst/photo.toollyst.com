import { MAX_CANVAS, parseAspect } from '../../core/place/geometry';
import type { Size } from '../../core/types';
import { type PropsOf, prop } from '../../schema';
import { defineLayer } from '../define';
import { FIXED_ASPECT_OPTIONS } from '../options';

export const border = defineLayer({
  kind: 'border',
  label: 'Border',
  description:
    'Adds space around the image, pads it to a ratio and rounds the corners.',
  role: 'geometry',
  props: {
    mode: prop.select({
      label: 'Border',
      default: 'even',
      options: [
        { value: 'even', label: 'Even' },
        { value: 'aspect', label: 'Pad to a ratio' },
      ],
    }),
    // Photoshop's Canvas Size adds up to 300,000 px a side: no most here
    // but the largest canvas (`borderLayout`; RT-180, was 50%).
    size: prop.number({
      of: 'short',
      label: 'Width',
      hint: 'A share of the shorter side of the image.',
      default: 5,
      min: 0,
      max: Number.POSITIVE_INFINITY,
      sliderMax: 50,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
    aspect: prop.select({
      label: 'Aspect ratio',
      default: '1:1',
      options: FIXED_ASPECT_OPTIONS,
      visible: (values) => values.mode === 'aspect',
    }),
    bottom: prop.number({
      of: 'short',
      label: 'Extra at the bottom',
      hint: 'More space below the photo, like a Polaroid.',
      default: 0,
      min: 0,
      max: Number.POSITIVE_INFINITY,
      sliderMax: 60,
      step: 0.5,
      unit: '%',
      slider: true,
      visible: (values) => values.mode === 'even',
    }),
    color: prop.color({ label: 'Color', default: '#ffffff', alpha: true }),
    radius: prop.number({
      of: 'short',
      label: 'Corner radius',
      hint: 'A share of the shorter side. 50% makes a circle or a pill.',
      default: 0,
      min: 0,
      max: 50,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
  },
  size: (input, values): Size | null => {
    const layout = borderLayout(input, values);
    return layout
      ? { width: layout.width, height: layout.height }
      : { width: input.width, height: input.height };
  },
});

/**
 * Where a border puts a `input` picture: the new canvas's size, the
 * picture's top left in it (whole pixels) and its corners' radius
 * (pixels). Null when it changes nothing. The canvas grows to the largest
 * there is (`MAX_CANVAS`) and no further, its border kept even.
 */
export function borderLayout(
  input: Size,
  props: PropsOf<typeof border.props>,
): {
  width: number;
  height: number;
  x: number;
  y: number;
  radius: number;
} | null {
  const short = Math.min(input.width, input.height);
  const long = Math.max(input.width, input.height);
  const pad = Math.min(
    Math.round((short * props.size) / 100),
    Math.max(0, Math.floor((MAX_CANVAS - long) / 2)),
  );
  const bottom =
    props.mode === 'even'
      ? Math.min(
          Math.round((short * props.bottom) / 100),
          Math.max(0, MAX_CANVAS - input.height - pad * 2),
        )
      : 0;
  let width = input.width + pad * 2;
  let height = input.height + pad * 2 + bottom;
  if (props.mode === 'aspect') {
    const aspect = parseAspect(props.aspect);
    if (aspect > 0) {
      if (width / height < aspect)
        width = Math.min(Math.round(height * aspect), MAX_CANVAS);
      else height = Math.min(Math.round(width / aspect), MAX_CANVAS);
    }
  }
  if (width === input.width && height === input.height && !props.radius) {
    return null;
  }
  return {
    width,
    height,
    x: Math.round((width - input.width) / 2),
    y: Math.round((height - bottom - input.height) / 2),
    radius: (Math.min(width, height) * props.radius) / 100,
  };
}
