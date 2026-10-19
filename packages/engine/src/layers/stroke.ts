import { dashPattern, type Fill } from '../core/paint-geometry';
import {
  type Arrowhead,
  arrowheads,
  customDashes,
  hasDots,
  MITER_LIMIT,
} from '../core/stroke-style';
import { type PathData, tracePath } from '../core/vector-path';
import { prop } from '../schema';
import type { VectorMark, VectorStroke, VectorTracer } from './vector';

/*
 * The outline shapes and paths share, as Illustrator's Stroke panel has it:
 * its dashes (solid, dashed, dotted, or dash and gap lengths of one's own),
 * its ends, its corners and their limit, where it sits on a closed edge,
 * and arrowheads on an open line. Defined once (`outlineProps`) and drawn
 * once (`strokedMarks`): the canvas, SVG and PDF all draw the marks these
 * give, and Outline stroke turns the same into filled outlines.
 */

type Values = Record<string, unknown>;
type When = (values: Values) => boolean;

/** The dash and gap props of a pattern of one's own, in order. */
export const DASH_KEYS = [
  'dash1',
  'gap1',
  'dash2',
  'gap2',
  'dash3',
  'gap3',
] as const;

const ARROW_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'open', label: 'Open arrow' },
  { value: 'circle', label: 'Circle' },
  { value: 'square', label: 'Square' },
  { value: 'bar', label: 'Bar' },
];

/**
 * The outline's props after its width and color: shown when `stroked`; its
 * corners and where it sits when `cornered` (an outline that turns
 * corners, closed); arrowheads when `open` (a line with ends). Its ends
 * are round to begin with, as they always were.
 */
export function outlineProps({
  stroked,
  cornered,
  open,
}: {
  stroked: When;
  cornered: When;
  open: When;
}) {
  const custom: When = (values) => stroked(values) && values.dash === 'custom';
  const length = (label: string, value: number) =>
    prop.number({
      of: 'short',
      label,
      hint: 'As a share of the photo’s shorter side. A dash of 0 with round ends is a dot.',
      default: value,
      min: 0,
      max: 20,
      step: 0.1,
      unit: '%',
      visible: custom,
    });
  const arrowed: When = (values) =>
    open(values) &&
    ((values.arrowStart ?? 'none') !== 'none' ||
      (values.arrowEnd ?? 'none') !== 'none');
  return {
    dash: prop.select({
      label: 'Outline style',
      default: 'solid',
      options: [
        { value: 'solid', label: 'Solid' },
        { value: 'dashed', label: 'Dashed' },
        { value: 'dotted', label: 'Dotted' },
        { value: 'custom', label: 'Custom dashes' },
      ],
      visible: stroked,
    }),
    dash1: length('Dash', 2),
    gap1: length('Gap', 1),
    dash2: length('Dash 2', 0),
    gap2: length('Gap 2', 0),
    dash3: length('Dash 3', 0),
    gap3: length('Gap 3', 0),
    cap: prop.select({
      label: 'Ends',
      hint: 'How the outline ends, and each dash: flat at the end, round, or square past it.',
      default: 'round',
      options: [
        { value: 'butt', label: 'Flat' },
        { value: 'round', label: 'Round' },
        { value: 'square', label: 'Square' },
      ],
      visible: stroked,
    }),
    join: prop.select({
      label: 'Corners',
      default: 'round',
      options: [
        { value: 'miter', label: 'Sharp' },
        { value: 'round', label: 'Round' },
        { value: 'bevel', label: 'Beveled' },
      ],
      visible: cornered,
    }),
    miterLimit: prop.number({
      label: 'Corner limit',
      hint: 'How far a sharp corner may reach, in outline widths, before it is cut off.',
      default: MITER_LIMIT,
      min: 1,
      max: 500,
      step: 0.5,
      unit: '×',
      visible: (values) => cornered(values) && values.join === 'miter',
    }),
    strokeAlign: prop.select({
      label: 'Outline position',
      hint: 'Over the edge, inside it or outside it. Only on a closed outline.',
      default: 'center',
      options: [
        { value: 'center', label: 'Center' },
        { value: 'inside', label: 'Inside' },
        { value: 'outside', label: 'Outside' },
      ],
      visible: cornered,
    }),
    arrowStart: prop.select({
      label: 'Start arrow',
      default: 'none',
      options: ARROW_OPTIONS,
      visible: open,
    }),
    arrowEnd: prop.select({
      label: 'End arrow',
      default: 'none',
      options: ARROW_OPTIONS,
      visible: open,
    }),
    arrowSize: prop.number({
      label: 'Arrow size',
      hint: 'As a share of what suits the outline’s width.',
      default: 100,
      min: 25,
      max: 500,
      unit: '%',
      slider: true,
      visible: arrowed,
    }),
  };
}

/**
 * Dash and gap lengths for a line `width` pixels wide on a picture whose
 * shorter side is `short` pixels: the preset patterns follow the width,
 * one's own is in % of the shorter side. Null for a solid line.
 */
export function dashesOf(
  values: Values,
  width: number,
  short: number,
): number[] | null {
  if (values.dash === 'custom') {
    return customDashes(
      DASH_KEYS.map((key) => ((Number(values[key]) || 0) / 100) * short),
    );
  }
  return dashPattern(String(values.dash), width).dashes;
}

/**
 * The outline a layer's values draw, `width` pixels wide on a picture whose
 * shorter side is `short` pixels. `corners`: it turns corners (not a lone
 * straight line), so its join counts; `closed`: every part of it is closed,
 * so it may sit inside or outside.
 */
export function strokeOf(
  values: Values,
  width: number,
  short: number,
  { corners, closed }: { corners: boolean; closed: boolean },
): VectorStroke {
  const dashes = dashesOf(values, width, short);
  // Dots only show round, whatever the line's ends.
  const cap =
    values.dash === 'dotted' || hasDots(dashes) ? 'round' : values.cap;
  const join = corners ? values.join : undefined;
  const align = closed ? values.strokeAlign : undefined;
  return {
    color: String(values.stroke),
    width,
    ...(dashes ? { dashes } : {}),
    ...(join === 'round' || join === 'bevel' ? { join } : {}),
    ...(join === 'miter'
      ? {
          join: 'miter' as const,
          miterLimit: Math.max(1, Number(values.miterLimit) || MITER_LIMIT),
        }
      : {}),
    ...(cap === 'round' || cap === 'square' ? { cap } : {}),
    ...(align === 'inside' || align === 'outside' ? { align } : {}),
  };
}

/** The arrowheads a layer's values put on `path`'s open ends (pixels). */
export function arrowsOf(
  values: Values,
  path: PathData,
  width: number,
): PathData {
  return arrowheads(path, {
    start: (values.arrowStart ?? 'none') as Arrowhead,
    end: (values.arrowEnd ?? 'none') as Arrowhead,
    width,
    scale: (Number(values.arrowSize) || 100) / 100,
  });
}

/**
 * A shape's or path's marks: `path` (pixels around its box's middle,
 * traced by `trace`) filled and outlined by its values, then its
 * arrowheads in the outline's color. No outline when `width` is 0.
 */
export function strokedMarks(
  values: Values,
  {
    path,
    trace,
    fill,
    fillRule,
    width,
    short,
    corners,
  }: {
    path: PathData;
    trace: (to: VectorTracer) => void;
    fill: Fill;
    fillRule?: 'nonzero' | 'evenodd';
    width: number;
    short: number;
    corners: boolean;
  },
): VectorMark[] {
  const closed = path.length > 0 && path.every((subpath) => subpath.closed);
  const mark: VectorMark = {
    trace,
    fill,
    ...(fillRule ? { fillRule } : {}),
    ...(width > 0
      ? { stroke: strokeOf(values, width, short, { corners, closed }) }
      : {}),
  };
  const arrows = width > 0 ? arrowsOf(values, path, width) : [];
  if (!arrows.length) return [mark];
  return [
    mark,
    {
      trace: (to) => tracePath(to, arrows, (point) => point),
      fill: { type: 'color', color: String(values.stroke) },
    },
  ];
}
