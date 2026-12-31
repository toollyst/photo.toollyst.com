import {
  DIMENSION_ENDS,
  DIMENSION_KINDS,
  DIMENSION_UNITS,
  type DimensionUnit,
} from '../../core/graph/dimension';
import { MAX_OUTLINE_WIDTH } from '../../core/place/geometry';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { TEXT_FONTS } from '../text/spec';
import { dimensionVector, gripOf, offsetAt } from './vector';

const is =
  (...kinds: string[]) =>
  (values: Record<string, unknown>) =>
    kinds.includes(String(values.dimension));

const KIND_LABELS: Record<(typeof DIMENSION_KINDS)[number], string> = {
  linear: 'Linear',
  angular: 'Angular',
  radial: 'Radial',
};

const END_LABELS: Record<(typeof DIMENSION_ENDS)[number], string> = {
  arrow: 'Arrow',
  open: 'Open arrow',
  tick: 'Tick',
  dot: 'Dot',
  none: 'None',
};

const UNIT_LABELS: Record<DimensionUnit, string> = {
  px: 'Pixels (px)',
  pt: 'Points (pt)',
  pc: 'Picas (pc)',
  in: 'Inches (in)',
  cm: 'Centimeters (cm)',
  mm: 'Millimeters (mm)',
  ft: 'Feet (ft)',
  m: 'Meters (m)',
};

/** Its line, pulled out from what it measures. */
const BESIDE = {
  prop: 'offset',
  label: 'Offset',
  at: gripOf,
  value: offsetAt,
};

export const dimension = defineLayer({
  kind: 'dimension',
  label: 'Dimension',
  description:
    'Measures and labels, as Illustrator’s Dimension tool does: a length between two points (aligned, across or down, with extension lines), the angle between two edges, or a circle’s radius or diameter, written in the units and scale you choose.',
  role: 'pixel',
  content: true,
  vector: dimensionVector,
  overlay: true,
  places: [
    {
      type: 'ends',
      label: 'Measured line',
      line: 'line',
      visible: is('linear'),
      beside: BESIDE,
    },
    {
      type: 'ends',
      label: 'Edge',
      line: 'line',
      joined: 'arm',
      visible: is('angular'),
      beside: BESIDE,
    },
    {
      type: 'ends',
      label: 'Second edge',
      line: 'arm',
      joined: 'line',
      visible: is('angular'),
    },
    { type: 'ends', label: 'Radius', line: 'line', visible: is('radial') },
  ],
  props: {
    dimension: prop.select({
      label: 'Dimension type',
      default: 'linear',
      options: DIMENSION_KINDS.map((value) => ({
        value,
        label: KIND_LABELS[value],
      })),
    }),
    direction: prop.select({
      label: 'Measure',
      default: 'aligned',
      compass: ['horizontal', 'vertical', 'horizontal', 'vertical'],
      options: [
        { value: 'aligned', label: 'Aligned' },
        { value: 'horizontal', label: 'Across' },
        { value: 'vertical', label: 'Down' },
      ],
      visible: is('linear'),
    }),
    measure: prop.select({
      label: 'Measure',
      default: 'radius',
      options: [
        { value: 'radius', label: 'Radius' },
        { value: 'diameter', label: 'Diameter' },
      ],
      visible: is('radial'),
    }),
    line: prop.line({
      label: 'Measured line',
      hint: 'Linear: the two points measured. Angular: one edge. Radial: the circle’s middle, then a point on it.',
      default: { x1: 0.25, y1: 0.6, x2: 0.75, y2: 0.6 },
    }),
    arm: prop.line({
      label: 'Second edge',
      hint: 'The other edge of the angle; the arc is round where the two edges meet.',
      default: { x1: 0.25, y1: 0.6, x2: 0.6, y2: 0.25 },
      visible: is('angular'),
    }),
    offset: prop.number({
      of: 'short',
      handed: true,
      label: 'Offset',
      hint: 'Linear: how far the dimension line is from what it measures (below 0, the other side). Angular: the arc’s radius. A share of the shorter side.',
      default: 6,
      min: -50,
      max: 50,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: is('linear', 'angular'),
    }),
    unit: prop.select({
      label: 'Units',
      default: 'px',
      options: DIMENSION_UNITS.map((value) => ({
        value,
        label: UNIT_LABELS[value],
      })),
      visible: is('linear', 'radial'),
    }),
    ppi: prop.number({
      label: 'Resolution',
      hint: 'Pixels an inch, to write inches, centimeters and points.',
      default: 72,
      min: 1,
      max: 2400,
      unit: 'ppi',
      visible: is('linear', 'radial'),
    }),
    scale: prop.number({
      label: 'Scale',
      hint: 'Real units for each unit drawn: a plan at 1:100 is 100.',
      default: 1,
      min: 0.001,
      max: 100000,
      step: 0.001,
      visible: is('linear', 'radial'),
    }),
    precision: prop.number({
      label: 'Decimals',
      default: 0,
      min: 0,
      max: 4,
      step: 1,
    }),
    showUnit: prop.boolean({ label: 'Show units', default: true }),
    prefix: prop.text({ label: 'Prefix', default: '', maxLength: 20 }),
    suffix: prop.text({ label: 'Suffix', default: '', maxLength: 20 }),
    color: prop.color({ label: 'Line color', default: '#000000' }),
    halo: prop.color({
      label: 'Outline color',
      hint: 'A line round all of it, so it reads on any photo.',
      default: 'transparent',
      alpha: true,
    }),
    lineWidth: prop.number({
      of: 'short',
      label: 'Line weight',
      hint: 'A share of the shorter side.',
      default: 0.3,
      // Illustrator's stroke weight is 0.001–1000 pt (RT-180; was 0.05–5%).
      min: 0.000005,
      max: MAX_OUTLINE_WIDTH,
      sliderMin: 0.05,
      sliderMax: 5,
      step: 0.05,
      unit: '%',
      slider: true,
    }),
    ends: prop.select({
      label: 'Ends',
      default: 'arrow',
      options: DIMENSION_ENDS.map((value) => ({
        value,
        label: END_LABELS[value],
      })),
    }),
    endSize: prop.number({
      of: 'short',
      label: 'End size',
      hint: 'A share of the shorter side.',
      default: 2,
      // Arrowheads fine enough for a 16384 px drawing (RT-180; was 0.2–10%).
      min: 0.005,
      max: 100,
      sliderMin: 0.2,
      sliderMax: 10,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    extensions: prop.boolean({
      label: 'Extension lines',
      hint: 'Lines from the points measured out to the dimension line.',
      default: true,
      visible: is('linear'),
    }),
    font: prop.select({
      label: 'Font',
      default: 'g:Inter',
      options: TEXT_FONTS,
      search: true,
      preview: 'font',
    }),
    fontSize: prop.number({
      of: 'short',
      label: 'Text size',
      hint: 'A share of the shorter side.',
      default: 3,
      // Any size, as type (RT-139; was 0.5–20); the slider runs 0.5–20.
      min: 0.001,
      max: Number.POSITIVE_INFINITY,
      sliderMin: 0.5,
      sliderMax: 20,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    textColor: prop.color({ label: 'Text color', default: '#000000' }),
    textPosition: prop.select({
      label: 'Text position',
      default: 'above',
      options: [
        { value: 'above', label: 'Above' },
        { value: 'below', label: 'Below' },
      ],
    }),
  },
});
