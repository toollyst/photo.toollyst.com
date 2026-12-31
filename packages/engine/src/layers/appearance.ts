import type { Fill } from '../core/paint/paint-geometry';
import {
  type AppearanceEntry,
  appearanceFill,
  appearanceStack,
} from '../core/path/appearance';
import { activeEffects, applyVectorEffects } from '../core/path/vector-effects';
import { mapPath, type PathData, tracePath } from '../core/path/vector-path';
import { prop } from '../schema';
import { DASH_KEYS, strokedMarks, strokeOf } from './stroke';
import {
  NO_FILL,
  type VectorMark,
  type VectorMix,
  type VectorStroke,
  type VectorTracer,
} from './vector';

/*
 * An object's appearance (`core/path/appearance.ts`) as what it draws: each
 * entry a mark or a few (a stroke with a width that changes is its filled
 * outline), sharing one mix, under or over the object's own fill and
 * outline. Shapes, paths and text take the prop from here; the canvas,
 * SVG and PDF draw the marks as they draw any (`paintMarks`,
 * `svg/vectors.ts`, `pdf/vectors.ts`).
 */

/** Whether it has only its own fill and outline: nothing of an appearance to blend with what is there. */
export const hasNoAppearance = ({ appearance }: Record<string, unknown>) =>
  !Array.isArray(appearance) || !appearance.length;

/**
 * The appearance prop: lengths in % of the picture's shorter side
 * (`of: 'short'`, shapes and paths) or of the font size (text).
 */
export const appearanceProp = (of?: 'short') =>
  prop.appearance({
    label: 'Appearance',
    hint: of
      ? 'More fills and outlines on it, each with its own paint, opacity and blend mode, over its own or behind them; the top one is drawn last. Widths and moves are % of the photo’s shorter side.'
      : 'More fills and outlines on the letters, each with its own paint, opacity and blend mode, over its own or behind them; the top one is drawn last. Widths and moves are % of the font size.',
    default: [],
    ...(of ? { of } : {}),
  });

/** What an object's entries are drawn on, in pixels around its box's middle. */
export type AppearanceHost = {
  /** Its outline, as `trace` draws it. */
  path: PathData;
  trace: (to: VectorTracer) => void;
  fillRule?: 'nonzero' | 'evenodd';
  /** Whether a fill shows on it (a closed outline). */
  fills: boolean;
  /** Its outline turns corners (not a lone straight line). */
  corners: boolean;
  /** Pixels in 1% of the unit its lengths are in. */
  unit: number;
  /** What a gradient runs across: its size and middle. */
  box: { width: number; height: number; cx: number; cy: number };
  /** Strokes over the edge only, one width all along (text's). */
  plain?: boolean;
};

const mixOf = (entry: AppearanceEntry, unit: number): VectorMix => ({
  opacity: entry.opacity / 100,
  blend: entry.blend,
  dx: entry.x * unit,
  dy: entry.y * unit,
});

/** A stroke entry as the outline values `strokeOf` and `strokedMarks` read. */
function strokeValues(entry: AppearanceEntry, plain = false) {
  return {
    stroke: entry.color,
    dash: entry.dash,
    ...Object.fromEntries(
      DASH_KEYS.map((key, index) => [key, entry.dashes[index] ?? 0]),
    ),
    cap: entry.cap,
    join: entry.join,
    miterLimit: entry.miterLimit,
    strokeAlign: plain ? 'center' : entry.align,
    widthProfile: plain ? 'uniform' : entry.profile,
    widthPoints: entry.widths,
  };
}

const paintOf = (entry: AppearanceEntry, box: AppearanceHost['box']) =>
  appearanceFill(entry, box.width, box.height, box.cx, box.cy);

/**
 * The outlines an entry draws on: the object's, or its own effects'
 * pieces of it (in the unit's 1% steps: the shorter side's, or text's
 * font size), each drawn on its own.
 */
function entryOutlines(
  entry: AppearanceEntry,
  host: AppearanceHost,
): { path: PathData; trace: (to: VectorTracer) => void }[] {
  const effects = activeEffects(entry.effects);
  if (!effects.length || !(host.unit > 0)) {
    return [{ path: host.path, trace: host.trace }];
  }
  const unit = host.unit;
  return applyVectorEffects(
    mapPath(host.path, ({ x, y }) => ({ x: x / unit, y: y / unit })),
    effects,
    host.fillRule ?? 'nonzero',
  ).map((piece) => {
    const path = mapPath(piece, ({ x, y }) => ({ x: x * unit, y: y * unit }));
    return {
      path,
      trace: (to: VectorTracer) => tracePath(to, path, (point) => point),
    };
  });
}

/** One entry's marks on the object, sharing its mix. */
export function entryMarks(
  entry: AppearanceEntry,
  host: AppearanceHost,
): VectorMark[] {
  const paint = paintOf(entry, host.box);
  if (paint.type === 'none') return [];
  const mix = mixOf(entry, host.unit);
  const rule = host.fillRule ? { fillRule: host.fillRule } : {};
  const outlines = entryOutlines(entry, host);
  if (entry.type === 'fill') {
    return host.fills
      ? outlines.map(({ trace }) => ({ trace, fill: paint, ...rule, mix }))
      : [];
  }
  const width = entry.width * host.unit;
  if (width <= 0) return [];
  // An effect may turn a straight line: then its corners count.
  const corners = host.corners || outlines[0]?.path !== host.path;
  return outlines.flatMap((outline) =>
    strokedMarks(strokeValues(entry, host.plain), {
      ...outline,
      fill: NO_FILL,
      ...rule,
      width,
      short: host.unit * 100,
      corners,
      paint,
    }).map((mark) => ({ ...mark, mix })),
  );
}

/**
 * An object's appearance as marks, bottom first: those drawn under its own
 * fill and outline, and those over them.
 */
export function appearanceMarks(
  value: unknown,
  host: AppearanceHost,
): { under: VectorMark[]; over: VectorMark[] } {
  const { under, over } = appearanceStack(value);
  return {
    under: under.flatMap((entry) => entryMarks(entry, host)),
    over: over.flatMap((entry) => entryMarks(entry, host)),
  };
}

/**
 * One entry as the canvas paints a shape it can only fill or stroke whole
 * (text's letters): its fill, or its stroke (over the edge, one width),
 * and its mix.
 */
export type EntryPaint = {
  fill: Fill | null;
  stroke: VectorStroke | null;
  mix: VectorMix;
};

/**
 * One entry as a paint the letters fill or stroke whole, its lengths in
 * pixels of `unit` per %, its gradient across `box`; null when it paints
 * nothing.
 */
export function entryPaint(
  entry: AppearanceEntry,
  unit: number,
  box: AppearanceHost['box'],
): EntryPaint | null {
  const paint = paintOf(entry, box);
  const width = entry.width * unit;
  if (paint.type === 'none' || (entry.type === 'stroke' && width <= 0)) {
    return null;
  }
  const mix = mixOf(entry, unit);
  if (entry.type === 'fill') return { fill: paint, stroke: null, mix };
  const stroke = strokeOf(strokeValues(entry, true), width, unit * 100, {
    corners: true,
    closed: false,
  });
  return {
    fill: null,
    stroke:
      paint.type === 'linear' || paint.type === 'radial'
        ? { ...stroke, gradient: paint }
        : stroke,
    mix,
  };
}

/**
 * An appearance as paints, bottom first, under and over the object's own:
 * lengths in pixels of `unit` per %, gradients across `box`.
 */
export function appearancePaints(
  value: unknown,
  unit: number,
  box: AppearanceHost['box'],
): { under: EntryPaint[]; over: EntryPaint[] } {
  const paints = (entries: AppearanceEntry[]) =>
    entries.flatMap((entry) => entryPaint(entry, unit, box) ?? []);
  const { under, over } = appearanceStack(value);
  return { under: paints(under), over: paints(over) };
}

/** Whether an appearance has an entry with live effects of its own. */
export const appearanceHasEffects = (value: unknown) => {
  const { under, over } = appearanceStack(value);
  return [...under, ...over].some(
    (entry) => activeEffects(entry.effects).length > 0,
  );
};
