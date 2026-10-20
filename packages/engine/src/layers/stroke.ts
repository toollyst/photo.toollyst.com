import { alignedDashes } from '../core/dash-align';
import { dashPattern, type Fill } from '../core/paint-geometry';
import { strokeLoops } from '../core/stroke-outline';
import {
  type Arrowhead,
  arrowheads,
  customDashes,
  hasDots,
  MITER_LIMIT,
} from '../core/stroke-style';
import {
  isVariableWidth,
  variableStroke,
  WIDTH_PROFILES,
  type WidthPoint,
  type WidthProfile,
  widthAt,
} from '../core/variable-stroke';
import { type PathData, tracePath } from '../core/vector-path';
import { prop } from '../schema';
import { type BrushArtLookup, brushMarks, brushProps } from './brushes';
import type { VectorMark, VectorStroke, VectorTracer } from './vector';

/*
 * The outline shapes and paths share, as Illustrator's Stroke panel has it:
 * its dashes (solid, dashed, dotted, or dash and gap lengths of one's own),
 * its ends, its corners and their limit, where it sits on a closed edge,
 * arrowheads on an open line, and a width that changes along it (a width
 * profile, or width points as the Width tool sets them), and a brush
 * (`layers/brushes.ts`). Defined once (`outlineProps`) and drawn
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

const PROFILE_LABELS: Record<WidthProfile, string> = {
  uniform: 'Uniform',
  lens: 'Thin at both ends',
  'taper-start': 'Thin at the start',
  'taper-end': 'Thin at the end',
  pinch: 'Thin in the middle',
  custom: 'Width points',
};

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
    dashAlign: prop.boolean({
      label: 'Align dashes to corners',
      hint: 'Fits the dashes between corners and ends, a little longer or shorter, so a dash sits on every corner and both ends. Only on an outline over the edge.',
      default: false,
      visible: (values) => stroked(values) && values.dash !== 'solid',
    }),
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
    widthProfile: prop.select({
      label: 'Width profile',
      hint: 'How the outline’s width changes along it, as a share of its width. Dashes and its position on the edge are left out when it changes.',
      default: 'uniform',
      options: WIDTH_PROFILES.map((value) => ({
        value,
        label: PROFILE_LABELS[value],
      })),
      visible: stroked,
    }),
    widthPoints: prop.widths({
      label: 'Width points',
      hint: 'Each a place along the outline (%) and its width there (% of the width). Between them the width eases from one to the next.',
      default: [],
      visible: (values) => stroked(values) && values.widthProfile === 'custom',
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
    arrowEndSize: prop.number({
      label: 'End arrow size',
      hint: 'The end’s own size; 0 is the same as the start’s.',
      default: 0,
      min: 0,
      max: 500,
      unit: '%',
      slider: true,
      visible: arrowed,
    }),
    ...brushProps(stroked),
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

/**
 * With its dashes aligned to corners, the line a stroke draws solid: its
 * dashes as open pieces of `path`; null when they aren't (a solid line,
 * or an outline inside or outside the edge).
 */
function alignedLine(
  values: Values,
  path: PathData,
  stroke: VectorStroke,
): PathData | null {
  if (values.dashAlign !== true || !stroke.dashes || stroke.align) return null;
  return alignedDashes(path, stroke.dashes);
}

/** A stroke without its dashes, to draw pieces that are dashes already. */
const solid = ({ dashes: _dashes, ...stroke }: VectorStroke): VectorStroke =>
  stroke;

/**
 * A layer's stroke on `path` (pixels) as filled outlines (nonzero): its
 * width (and width profile), dashes, corners and ends, and its arrowheads
 * apart. What Distort Appearance bends, drawn or expanded.
 */
export function strokeOutlines(
  values: Values,
  path: PathData,
  { width, short, corners }: { width: number; short: number; corners: boolean },
): { strokes: PathData[]; arrows: PathData } {
  const closed = path.length > 0 && path.every((subpath) => subpath.closed);
  const profile = (values.widthProfile ?? 'uniform') as WidthProfile;
  const points = (values.widthPoints ?? []) as WidthPoint[];
  const geometry = strokeOf(values, width, short, { corners, closed });
  const pieces = alignedLine(values, path, geometry);
  const strokes = isVariableWidth(profile, points)
    ? [
        variableStroke(
          path,
          width,
          (t) => widthAt(profile, points, t),
          geometry.cap ?? 'butt',
        ),
      ]
    : strokeLoops(pieces ?? path, pieces ? solid(geometry) : geometry);
  return { strokes, arrows: arrowsOf(values, path, width) };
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
    endScale:
      (Number(values.arrowEndSize) || Number(values.arrowSize) || 100) / 100,
  });
}

/**
 * A shape's or path's marks: `path` (pixels around its box's middle,
 * traced by `trace`) filled and outlined by its values, then its
 * arrowheads in the outline's color. No outline when `width` is 0. The
 * outline is painted with `paint` when given (a gradient), else its color.
 * With a brush, the brush draws the outline instead (`brushMarks`: its
 * width profile still counts, dashes and arrowheads not); `art` finds the
 * layers it draws.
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
    paint,
    art,
    bend,
  }: {
    path: PathData;
    trace: (to: VectorTracer) => void;
    fill: Fill;
    fillRule?: 'nonzero' | 'evenodd';
    width: number;
    short: number;
    corners: boolean;
    paint?: Fill;
    art?: BrushArtLookup;
    /**
     * Distort Appearance: `path` is bent from `bend.path` by `bend.by`, and
     * the stroke is outlined on the line as it was and bent with it, its
     * width bending too.
     */
    bend?: { path: PathData; by: (piece: PathData) => PathData };
  },
): VectorMark[] {
  const closed = path.length > 0 && path.every((subpath) => subpath.closed);
  const profile = (values.widthProfile ?? 'uniform') as WidthProfile;
  const points = (values.widthPoints ?? []) as WidthPoint[];
  const varies = width > 0 && isVariableWidth(profile, points);
  const color: Fill = paint ?? {
    type: 'color' as const,
    color: String(values.stroke),
  };
  const brushed = brushMarks(values, {
    path,
    width,
    color,
    art,
    ...(varies ? { share: (t: number) => widthAt(profile, points, t) } : {}),
  });
  if (brushed) {
    return [{ trace, fill, ...(fillRule ? { fillRule } : {}) }, ...brushed];
  }
  if (bend && width > 0) {
    const outlined = (piece: PathData): VectorMark => {
      const bent = bend.by(piece);
      return {
        trace: (to) => tracePath(to, bent, (point) => point),
        fill: color,
        outline: true,
      };
    };
    const { strokes, arrows } = strokeOutlines(values, bend.path, {
      width,
      short,
      corners,
    });
    return [
      { trace, fill, ...(fillRule ? { fillRule } : {}) },
      ...strokes.map(outlined),
      ...(arrows.length
        ? [
            {
              trace: outlined(arrows).trace,
              fill: color,
              arrowheads: true as const,
            },
          ]
        : []),
    ];
  }
  const gradient =
    color.type === 'linear' || color.type === 'radial' ? color : null;
  const mark: VectorMark = {
    trace,
    fill,
    ...(fillRule ? { fillRule } : {}),
    ...(width > 0 && !varies
      ? {
          stroke: {
            ...strokeOf(values, width, short, { corners, closed }),
            ...(gradient ? { gradient } : {}),
          },
        }
      : {}),
  };
  const pieces = mark.stroke ? alignedLine(values, path, mark.stroke) : null;
  if (pieces && mark.stroke) {
    // The dashes are pieces of the line, stroked solid over the fill.
    const { stroke, ...filled } = mark;
    return [
      filled,
      {
        trace: (to) => tracePath(to, pieces, (point) => point),
        fill: { type: 'none' },
        stroke: solid(stroke),
      },
      ...arrowMarks(values, path, width, color),
    ];
  }
  const marks = [mark];
  if (varies) {
    const cap =
      values.cap === 'round' || values.cap === 'square' ? values.cap : 'butt';
    const outline = variableStroke(
      path,
      width,
      (t) => widthAt(profile, points, t),
      cap,
    );
    marks.push({
      trace: (to) => tracePath(to, outline, (point) => point),
      fill: color,
      outline: true,
    });
  }
  marks.push(...arrowMarks(values, path, width, color));
  return marks;
}

/** The arrowheads a layer's values put on `path`, in the outline's color. */
function arrowMarks(
  values: Values,
  path: PathData,
  width: number,
  color: Fill,
): VectorMark[] {
  const arrows = width > 0 ? arrowsOf(values, path, width) : [];
  return arrows.length
    ? [
        {
          trace: (to) => tracePath(to, arrows, (point) => point),
          fill: color,
          arrowheads: true,
        },
      ]
    : [];
}
