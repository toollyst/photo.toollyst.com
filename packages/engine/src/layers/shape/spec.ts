import { MAX_OUTLINE_WIDTH } from '../../core/place/geometry';
import { prop } from '../../schema';
import { appearanceProp, hasNoAppearance } from '../appearance';
import { defineLayer } from '../define';
import { solidFilled } from '../filled-solid';
import { effectsProp, envelopeProps } from '../live-effects';
import { betweenOf, noiseFillProps, solidFill } from '../noise-gradient';
import { FILL_STYLE_OPTIONS, patternFillProps } from '../pattern-fill';
import { gradedFill, radialFillProps, turnedFill } from '../radial-fill';
import { outlineProps } from '../stroke';
import { threeDProps } from '../three-d';
import { shapeCorners } from './geometry';
import { shapeOutline, shapeVector } from './vector';

const outlined = (values: Record<string, unknown>) =>
  Number(values.strokeWidth) > 0;

const filled = (values: Record<string, unknown>) => values.shape !== 'line';

const gradient = (values: Record<string, unknown>) =>
  filled(values) && turnedFill(values);

const graded = (values: Record<string, unknown>) =>
  filled(values) && gradedFill(values);

const pointed = (values: Record<string, unknown>) =>
  values.shape === 'polygon' || values.shape === 'star';

const each = (values: Record<string, unknown>) =>
  values.shape === 'rect' && values.corners === 'each';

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
  laysOver: hasNoAppearance,
  handles: { type: 'transform', prop: 'placement' },
  places: [
    {
      type: 'corners',
      label: 'Round corners',
      box: 'placement',
      // Bent or turned in space, they aren't where the box has them.
      visible: ({ threeD, warp }) => threeD === 'none' && warp === 'none',
      of: (props, box) =>
        shapeCorners(props as Parameters<typeof shapeCorners>[0], box),
    },
    {
      type: 'arc',
      label: 'Piece of a pie',
      box: 'placement',
      visible: ({ shape: kind, threeD, warp }) =>
        kind === 'ellipse' && threeD === 'none' && warp === 'none',
      start: 'pieStart',
      end: 'pieEnd',
    },
  ],
  filledSolid: solidFilled,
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
      // Illustrator's polygons take 3–1000 sides, its stars 3–1000 points
      // (RT-180; was 100).
      min: 3,
      max: 1000,
      sliderMax: 100,
      step: 1,
      slider: true,
      visible: pointed,
    }),
    depth: prop.number({
      label: 'Star depth',
      hint: 'How far the star’s inner corners reach in, as a share of its size.',
      default: 50,
      // Illustrator's Star takes its inner radius freely, from the outer
      // one down to 0 (RT-180b; was 10–90%).
      min: 0,
      max: 100,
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
      alpha: 'part',
      visible: filled,
    }),
    fillEnd: prop.color({
      label: 'Gradient end',
      default: '#3366ff',
      alpha: 'part',
      visible: (values) => graded(values) && solidFill(values),
    }),
    fillStops: prop.stops({
      label: 'Gradient colors',
      hint: 'Colors between the fill and the gradient end, each at its place along the gradient.',
      default: [],
      ends: ['fill', 'fillEnd'],
      between: 'fillBetween',
      visible: (values) => graded(values) && solidFill(values),
    }),
    fillBetween: betweenOf((values) => graded(values) && solidFill(values)),
    fillAngle: prop.number({
      label: 'Gradient angle',
      default: 90,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: gradient,
    }),
    ...noiseFillProps(graded),
    ...radialFillProps(filled),
    ...patternFillProps(filled),
    strokeWidth: prop.number({
      of: 'short',
      label: 'Outline',
      hint: 'Width of the outline, as a share of the photo’s shorter side.',
      default: 0,
      min: 0,
      max: MAX_OUTLINE_WIDTH,
      sliderMax: 10,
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
    corners: prop.select({
      label: 'Corners',
      hint: 'Every corner alike, or each rounded its own way.',
      default: 'same',
      options: [
        { value: 'same', label: 'All alike' },
        { value: 'each', label: 'Each its own' },
      ],
      visible: (values) => values.shape === 'rect',
    }),
    radius: prop.number({
      label: 'Round corners',
      hint: 'Or pull the point in a corner on the photo. Press it first, or hold ⌥, for that one alone.',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
      visible: (values) =>
        (values.shape === 'rect' && values.corners !== 'each') ||
        values.shape === 'bubble' ||
        pointed(values),
    }),
    radiusTopLeft: prop.number({
      label: 'Top left corner',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
      visible: each,
    }),
    radiusTopRight: prop.number({
      label: 'Top right corner',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
      visible: each,
    }),
    radiusBottomRight: prop.number({
      label: 'Bottom right corner',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
      visible: each,
    }),
    radiusBottomLeft: prop.number({
      label: 'Bottom left corner',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
      visible: each,
    }),
    cornerType: prop.select({
      label: 'Corner type',
      default: 'round',
      options: [
        { value: 'round', label: 'Round' },
        { value: 'inverted', label: 'Inverted round' },
        { value: 'chamfer', label: 'Chamfer' },
      ],
      visible: (values) => values.shape === 'rect' || pointed(values),
    }),
    pieStart: prop.number({
      label: 'Pie start',
      hint: 'Where the ellipse begins, counterclockwise from 3 o’clock.',
      default: 0,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: (values) => values.shape === 'ellipse',
    }),
    pieEnd: prop.number({
      label: 'Pie end',
      hint: 'Where it ends; the same as the start draws the whole ellipse.',
      default: 360,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: (values) => values.shape === 'ellipse',
    }),
    appearance: appearanceProp('short'),
    effects: effectsProp(),
    ...envelopeProps(),
    ...threeDProps(),
  },
});
