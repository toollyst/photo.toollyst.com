import { prop } from '../../schema';
import { appearanceProp } from '../appearance';
import { defineLayer } from '../define';
import { effectsProp, envelopeProps } from '../live-effects';
import { FILL_STYLE_OPTIONS, patternFillProps } from '../pattern-fill';
import { radialFillProps } from '../radial-fill';
import { outlineProps } from '../stroke';
import { threeDProps } from '../three-d';
import { shapeOutline, shapeVector } from './vector';

const outlined = (values: Record<string, unknown>) =>
  Number(values.strokeWidth) > 0;

const filled = (values: Record<string, unknown>) => values.shape !== 'line';

const gradient = (values: Record<string, unknown>) =>
  filled(values) && values.fillStyle === 'gradient';

const graded = (values: Record<string, unknown>) =>
  filled(values) &&
  (values.fillStyle === 'gradient' || values.fillStyle === 'radial');

const pointed = (values: Record<string, unknown>) =>
  values.shape === 'polygon' || values.shape === 'star';

export const shape = defineLayer({
  kind: 'shape',
  label: 'Shape',
  description:
    'Draws a shape over the photo: a rectangle, an ellipse, a line, a polygon, a star, an arrow or a speech bubble, filled with a color, a gradient or a pattern, with a solid, dashed or dotted outline, and arrowheads on a line.',
  role: 'pixel',
  content: true,
  vector: shapeVector,
  outline: shapeOutline,
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    shape: prop.select({
      label: 'Shape',
      default: 'rect',
      options: [
        { value: 'rect', label: 'Rectangle' },
        { value: 'ellipse', label: 'Ellipse' },
        { value: 'line', label: 'Line' },
        { value: 'polygon', label: 'Polygon' },
        { value: 'star', label: 'Star' },
        { value: 'arrow', label: 'Arrow' },
        { value: 'bubble', label: 'Speech bubble' },
      ],
    }),
    points: prop.number({
      label: 'Points',
      hint: 'Sides of a polygon, or points of a star.',
      default: 5,
      min: 3,
      max: 12,
      step: 1,
      slider: true,
      visible: pointed,
    }),
    depth: prop.number({
      label: 'Star depth',
      hint: 'How far the star’s inner corners reach in, as a share of its size.',
      default: 50,
      min: 10,
      max: 90,
      unit: '%',
      slider: true,
      visible: (values) => values.shape === 'star',
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0.3, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
    }),
    fillStyle: prop.select({
      label: 'Fill type',
      default: 'solid',
      options: FILL_STYLE_OPTIONS,
      visible: filled,
    }),
    fill: prop.color({
      label: 'Fill',
      default: '#ffffff',
      alpha: true,
      visible: filled,
    }),
    fillEnd: prop.color({
      label: 'Gradient end',
      default: '#3366ff',
      alpha: true,
      visible: graded,
    }),
    fillStops: prop.stops({
      label: 'Gradient colors',
      hint: 'Colors between the fill and the gradient end, each at its place along the gradient.',
      default: [],
      ends: ['fill', 'fillEnd'],
      visible: graded,
    }),
    fillAngle: prop.number({
      label: 'Gradient angle',
      default: 90,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: gradient,
    }),
    ...radialFillProps(filled),
    ...patternFillProps(filled),
    strokeWidth: prop.number({
      of: 'short',
      label: 'Outline',
      hint: 'Width of the outline, as a share of the photo’s shorter side.',
      default: 0,
      min: 0,
      max: 10,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    stroke: prop.color({
      label: 'Outline color',
      default: '#000000',
      visible: outlined,
    }),
    ...outlineProps({
      stroked: (values) => outlined(values) || values.shape === 'line',
      cornered: (values) => outlined(values) && values.shape !== 'line',
      open: (values) => values.shape === 'line',
    }),
    radius: prop.number({
      label: 'Round corners',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
      visible: (values) => values.shape === 'rect' || values.shape === 'bubble',
    }),
    appearance: appearanceProp('short'),
    effects: effectsProp(),
    ...envelopeProps(),
    ...threeDProps(),
  },
});
