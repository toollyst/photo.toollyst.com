import { MAX_OUTLINE_WIDTH } from '../../core/place/geometry';
import { prop } from '../../schema';
import { appearanceProp, hasNoAppearance } from '../appearance';
import { defineLayer } from '../define';
import { effectsProp, envelopeProps } from '../live-effects';
import { betweenOf, noiseFillProps, solidFill } from '../noise-gradient';
import { FILL_STYLE_OPTIONS, patternFillProps } from '../pattern-fill';
import { radialFillProps } from '../radial-fill';
import { outlineProps } from '../stroke';
import { threeDProps } from '../three-d';
import { pathOutline, pathVector } from './vector';

const gradient = (values: Record<string, unknown>) =>
  values.fillStyle === 'gradient';

const graded = (values: Record<string, unknown>) =>
  values.fillStyle === 'gradient' || values.fillStyle === 'radial';

const outlined = (values: Record<string, unknown>) =>
  Number(values.strokeWidth) > 0;

/** A leaf-like closed curve, until the pen draws something else. */
const LEAF = [
  {
    closed: true,
    points: [
      { x: 0.5, y: 0, in: { x: 0.1, y: 0.25 }, out: { x: 0.9, y: 0.25 } },
      { x: 0.5, y: 1, in: { x: 0.9, y: 0.75 }, out: { x: 0.1, y: 0.75 } },
    ],
  },
];

export const path = defineLayer({
  kind: 'path',
  label: 'Path',
  description:
    'Draws a vector path, as a pen tool makes it: straight and curved lines, open or closed, filled and outlined.',
  role: 'pixel',
  content: true,
  vector: pathVector,
  outline: pathOutline,
  overlay: true,
  laysOver: hasNoAppearance,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    path: prop.path({
      label: 'Path',
      hint: 'Draw it with the pen (P), and edit its points on the canvas.',
      default: LEAF,
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0.35, y: 0.25, width: 0.3, height: 0.5, rotation: 0 },
    }),
    fillStyle: prop.select({
      label: 'Fill type',
      default: 'solid',
      options: FILL_STYLE_OPTIONS,
    }),
    fill: prop.color({ label: 'Fill', default: '#ffffff', alpha: true }),
    fillEnd: prop.color({
      label: 'Gradient end',
      default: '#3366ff',
      alpha: true,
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
    ...radialFillProps(),
    ...patternFillProps(),
    fillRule: prop.select({
      label: 'Holes',
      hint: 'Where a path crosses itself or one shape sits inside another: Even-odd leaves a hole, Fill all fills it.',
      default: 'evenodd',
      options: [
        { value: 'evenodd', label: 'Even-odd' },
        { value: 'nonzero', label: 'Fill all' },
      ],
    }),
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
      stroked: outlined,
      cornered: outlined,
      open: outlined,
    }),
    appearance: appearanceProp('short'),
    effects: effectsProp(),
    ...envelopeProps(),
    ...threeDProps(),
  },
});
