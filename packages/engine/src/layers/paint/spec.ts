import { MAX_SEGMENTS, MIN_SEGMENTS } from '../../core/symmetry';
import type { Stroke } from '../../core/types';
import { prop } from '../../schema';
import { defineLayer } from '../define';

const symmetric = (values: { symmetry?: unknown }) =>
  values.symmetry !== undefined && values.symmetry !== 'none';
const curved = (values: { symmetry?: unknown }) =>
  values.symmetry === 'wavy' ||
  values.symmetry === 'circle' ||
  values.symmetry === 'spiral' ||
  values.symmetry === 'parallel';

/** Whether a paint stroke reads the picture under the layer: an auto mask, a mixer brush sampling all layers. */
export const readsUnder = (stroke: Stroke) =>
  stroke.autoMask !== undefined ||
  (!!stroke.brush?.mixer && !stroke.erase && !!stroke.brush.sampleAll);

export const paint = defineLayer({
  kind: 'paint',
  label: 'Paint',
  description:
    'Brush strokes painted on the photo, each in its own color and softness. The eraser takes paint away. With symmetry, each stroke is painted again mirrored or turned round a center.',
  role: 'pixel',
  content: true,
  overlay: true,
  seesThrough: ({ strokes }) =>
    Array.isArray(strokes) && strokes.some(readsUnder),
  props: {
    strokes: prop.strokes({ label: 'Strokes', default: [] }),
    symmetry: prop.select({
      label: 'Symmetry',
      hint: 'Photoshop’s paint symmetry: each stroke painted again across the axes or a curve, or round the center.',
      default: 'none',
      options: [
        { value: 'none', label: 'None' },
        { value: 'vertical', label: 'Vertical' },
        { value: 'horizontal', label: 'Horizontal' },
        { value: 'dual', label: 'Dual axis' },
        { value: 'diagonal', label: 'Diagonal' },
        { value: 'wavy', label: 'Wavy' },
        { value: 'circle', label: 'Circle' },
        { value: 'spiral', label: 'Spiral' },
        { value: 'parallel', label: 'Parallel lines' },
        { value: 'radial', label: 'Radial' },
        { value: 'mandala', label: 'Mandala' },
      ],
    }),
    symmetryX: prop.number({
      label: 'Center across',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: symmetric,
    }),
    symmetryY: prop.number({
      label: 'Center down',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: symmetric,
    }),
    symmetryAngle: prop.number({
      label: 'Axis angle',
      hint: 'Degrees the axes are turned, clockwise.',
      default: 0,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible: symmetric,
    }),
    segments: prop.number({
      label: 'Segments',
      hint: 'How many times round the center.',
      default: 6,
      min: MIN_SEGMENTS,
      max: MAX_SEGMENTS,
      step: 1,
      visible: (values) =>
        values.symmetry === 'radial' || values.symmetry === 'mandala',
    }),
    symmetrySize: prop.number({
      label: 'Curve size',
      hint: 'The circle’s radius, the wave’s length, or the gap between the spiral’s turns or the parallel lines, in % of the shorter side.',
      default: 25,
      min: 1,
      max: 100,
      unit: '%',
      slider: true,
      visible: curved,
    }),
  },
});
