import type { Size } from '../../core/types';
import { type PropsOf, prop } from '../../schema';
import { defineLayer } from '../define';

const tilted = (values: Record<string, unknown>) => values.angle !== 0;

export const transform = defineLayer({
  kind: 'transform',
  label: 'Rotate and flip',
  description:
    'Turns the image in quarter turns, mirrors it or straightens it.',
  role: 'geometry',
  // Filling the corners from the picture takes a while.
  heavy: (props) => props.angle !== 0 && props.edges === 'fill',
  props: {
    rotate: prop.select({
      label: 'Rotate',
      default: 0,
      options: [
        { value: 0, label: '0°' },
        { value: 90, label: '90°' },
        { value: 180, label: '180°' },
        { value: 270, label: '270°' },
      ],
    }),
    flipH: prop.boolean({ label: 'Flip horizontally', default: false }),
    flipV: prop.boolean({ label: 'Flip vertically', default: false }),
    angle: prop.number({
      label: 'Straighten',
      default: 0,
      min: -45,
      max: 45,
      step: 0.1,
      unit: '°',
      slider: true,
    }),
    edges: prop.select({
      label: 'Edges',
      hint: 'Straightening leaves empty corners. Crop them off, grow the canvas, or grow it and fill them from the picture.',
      default: 'crop',
      options: [
        { value: 'crop', label: 'Crop to fill' },
        { value: 'expand', label: 'Expand canvas' },
        { value: 'fill', label: 'Content-aware fill' },
      ],
      visible: tilted,
    }),
    background: prop.color({
      label: 'Corner color',
      default: 'transparent',
      alpha: true,
      visible: (values) => tilted(values) && values.edges === 'expand',
    }),
  },
  size: (input, values): Size | null => transformedSize(input, values),
});

/**
 * The canvas a quarter turn and a tilt make of an `input` picture (a flip
 * keeps it); filled corners grow it as Expand does.
 */
export function transformedSize(
  input: Size,
  values: Pick<PropsOf<typeof transform.props>, 'rotate' | 'angle' | 'edges'>,
): Size {
  const turned = turnedSize(input, Number(values.rotate));
  return values.angle
    ? straightenedSize(turned, values.angle, values.edges)
    : turned;
}

/** The canvas a quarter turn of `degrees` makes. */
export function turnedSize(input: Size, degrees: number): Size {
  const sideways = degrees === 90 || degrees === 270;
  return sideways
    ? { width: input.height, height: input.width }
    : { width: input.width, height: input.height };
}

/**
 * The canvas a tilt of `degrees` makes, in whole pixels: the turned
 * picture's upright box, or with `crop` edges the largest upright box of
 * the picture's shape inside it.
 */
export function straightenedSize(
  input: Size,
  degrees: number,
  edges: string,
): Size {
  const theta = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(theta));
  const sin = Math.abs(Math.sin(theta));
  const { width: w, height: h } = input;
  let width: number;
  let height: number;
  if (edges !== 'crop') {
    width = w * cos + h * sin;
    height = w * sin + h * cos;
  } else {
    const scale = Math.min(w / (w * cos + h * sin), h / (w * sin + h * cos));
    width = w * scale;
    height = h * scale;
  }
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

/**
 * Where a point of a `input` picture (0–1 across and down) lands when it
 * is turned `degrees` round its middle into the middle of a `size`
 * canvas, in that canvas's pixels.
 */
export function tiltMap(
  input: Size,
  degrees: number,
  size: Size,
): (s: number, t: number) => [number, number] {
  const theta = (degrees * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const { width: w, height: h } = input;
  return (s, t) => {
    const x = s * w - w / 2;
    const y = t * h - h / 2;
    return [
      size.width / 2 + x * cos - y * sin,
      size.height / 2 + x * sin + y * cos,
    ];
  };
}
