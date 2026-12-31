import { type CanvasBlend, isCanvasBlend } from '../color/blend-modes';
import {
  type ColorStop,
  type Fill,
  gradientLine,
  gradientStops,
  normalizeStops,
} from '../paint/paint-geometry';
import { clamp } from '../place/geometry';
import {
  LINE_CAPS,
  LINE_JOINS,
  type LineCap,
  type LineJoin,
  MITER_LIMIT,
  STROKE_ALIGNS,
  type StrokeAlign,
} from './stroke-style';
import {
  normalizeWidthPoints,
  WIDTH_PROFILES,
  type WidthPoint,
  type WidthProfile,
} from './variable-stroke';
import {
  normalizeEffects,
  scaleEffects,
  type VectorEffect,
} from './vector-effects';

/*
 * Illustrator's Appearance: more fills and strokes on one object (a shape,
 * a path, text), over or under its own fill and outline. Each entry has its
 * own paint (a color, or a linear or radial gradient across the object),
 * opacity and blend mode; a stroke its width, place on the edge, dashes,
 * ends, corners and width profile; and either may be moved off the object
 * (Illustrator's Transform effect) and changed by live effects of its own
 * (`core/path/vector-effects.ts`: Offset Path on one stroke, Roughen on one
 * fill), over the object's outline, after the object's own effects. Kept as plain data on the layer (its
 * `appearance` prop), only what differs from the defaults, so a document
 * stays short; `resolveEntry` fills the rest in. Lengths are % of a unit
 * the layer says: the picture's shorter side for shapes and paths, the
 * font size for text.
 */

export const APPEARANCE_TYPES = ['fill', 'stroke'] as const;
export type AppearanceType = (typeof APPEARANCE_TYPES)[number];

export const APPEARANCE_PAINTS = ['color', 'linear', 'radial'] as const;
export type AppearancePaint = (typeof APPEARANCE_PAINTS)[number];

export const APPEARANCE_DASHES = [
  'solid',
  'dashed',
  'dotted',
  'custom',
] as const;
export type AppearanceDash = (typeof APPEARANCE_DASHES)[number];

/**
 * The longest a width, dash or move may be, in % of the layer's unit: on
 * text the unit is the font size, and Illustrator's 1000 pt stroke on its
 * least type, 0.1 pt, is a million percent of it (RT-180b; was 100).
 */
export const MAX_APPEARANCE_LENGTH = 1_000_000;
/** Custom dashes: three dash and gap pairs. */
export const MAX_APPEARANCE_DASHES = 6;

/** One fill or stroke of an object's appearance, every value said. */
export type AppearanceEntry = {
  type: AppearanceType;
  paint: AppearancePaint;
  /** Its color, or a gradient's start: `#rrggbb` or `transparent`. */
  color: string;
  /** The global swatch its color follows; empty: none. */
  swatch: string;
  /** A gradient's end color, and the swatch that follows. */
  end: string;
  endSwatch: string;
  /** A gradient's colors between, each at its place (0–100). */
  stops: ColorStop[];
  /** A linear gradient's angle, degrees (0: left to right). */
  angle: number;
  /** 0–100. */
  opacity: number;
  blend: CanvasBlend;
  /** A stroke's width, % of the unit. */
  width: number;
  /** On a closed outline: over its edge, inside or outside it. */
  align: StrokeAlign;
  dash: AppearanceDash;
  /** Custom dashes: dash, gap, dash, gap… in % of the unit. */
  dashes: number[];
  cap: LineCap;
  join: LineJoin;
  miterLimit: number;
  profile: WidthProfile;
  widths: WidthPoint[];
  /** Moved across and down, % of the unit, along the object's own axes. */
  x: number;
  y: number;
  /** Drawn under the object's own fill and outline, not over them. */
  behind: boolean;
  hidden: boolean;
  /**
   * Live effects on this entry's outline only, in order; lengths in % of
   * the unit. Text takes them on its letters' outlines (a font whose
   * outlines load; not a device font).
   */
  effects: VectorEffect[];
};

/** An entry as a layer keeps it: its type, and what differs from the defaults. */
export type StoredEntry = Partial<AppearanceEntry> & { type: AppearanceType };

export const ENTRY_DEFAULTS: Omit<AppearanceEntry, 'type'> = {
  paint: 'color',
  color: '#000000',
  swatch: '',
  end: '#ffffff',
  endSwatch: '',
  stops: [],
  angle: 90,
  opacity: 100,
  blend: 'source-over',
  width: 1,
  align: 'center',
  dash: 'solid',
  dashes: [],
  cap: 'round',
  join: 'round',
  miterLimit: MITER_LIMIT,
  profile: 'uniform',
  widths: [],
  x: 0,
  y: 0,
  behind: false,
  hidden: false,
  effects: [],
};

/** What a fill uses; the stroke's own values mean nothing on it. */
const STROKE_ONLY = new Set<keyof AppearanceEntry>([
  'width',
  'align',
  'dash',
  'dashes',
  'cap',
  'join',
  'miterLimit',
  'profile',
  'widths',
]);

const HEX = /^#[0-9a-f]{6}$/i;

const oneOf = <T extends string>(
  options: readonly T[],
  value: unknown,
  fallback: T,
): T => (options.includes(value as T) ? (value as T) : fallback);

const numberOr = (
  value: unknown,
  fallback: number,
  min: number,
  max: number,
) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(clamp(value, min, max) * 100) / 100
    : fallback;

const lengthOr = (value: unknown, fallback: number, min: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, min, MAX_APPEARANCE_LENGTH)
    : fallback;

const colorOr = (value: unknown, fallback: string) =>
  typeof value === 'string' && (HEX.test(value) || value === 'transparent')
    ? value.toLowerCase()
    : fallback;

const textOr = (value: unknown, fallback: string) =>
  typeof value === 'string' ? value : fallback;

/** An entry with every value said and in range; null when it is not one. */
export function resolveEntry(value: unknown): AppearanceEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (!APPEARANCE_TYPES.includes(raw.type as AppearanceType)) return null;
  const d = ENTRY_DEFAULTS;
  // Lengths kept as given: Illustrator works to 0.001 pt, finer than a
  // hundredth of a percent of a large picture (RT-180b).
  const length = (key: string, fallback: number, min = 0) =>
    lengthOr(raw[key], fallback, min);
  return {
    type: raw.type as AppearanceType,
    paint: oneOf(APPEARANCE_PAINTS, raw.paint, d.paint),
    color: colorOr(raw.color, d.color),
    swatch: textOr(raw.swatch, d.swatch),
    end: colorOr(raw.end, d.end),
    endSwatch: textOr(raw.endSwatch, d.endSwatch),
    stops: Array.isArray(raw.stops) ? normalizeStops(raw.stops) : [],
    angle: numberOr(raw.angle, d.angle, 0, 360),
    opacity: numberOr(raw.opacity, d.opacity, 0, 100),
    blend: isCanvasBlend(raw.blend) ? raw.blend : d.blend,
    width: length('width', d.width),
    align: oneOf(STROKE_ALIGNS, raw.align, d.align),
    dash: oneOf(APPEARANCE_DASHES, raw.dash, d.dash),
    dashes: Array.isArray(raw.dashes)
      ? raw.dashes
          .slice(0, MAX_APPEARANCE_DASHES)
          .map((each) => lengthOr(each, 0, 0))
      : [],
    cap: oneOf(LINE_CAPS, raw.cap, d.cap),
    join: oneOf(LINE_JOINS, raw.join, d.join),
    miterLimit: numberOr(raw.miterLimit, d.miterLimit, 1, 500),
    profile: oneOf(WIDTH_PROFILES, raw.profile, d.profile),
    widths: Array.isArray(raw.widths) ? normalizeWidthPoints(raw.widths) : [],
    x: length('x', d.x, -MAX_APPEARANCE_LENGTH),
    y: length('y', d.y, -MAX_APPEARANCE_LENGTH),
    behind: typeof raw.behind === 'boolean' ? raw.behind : d.behind,
    hidden: typeof raw.hidden === 'boolean' ? raw.hidden : d.hidden,
    effects: Array.isArray(raw.effects) ? normalizeEffects(raw.effects) : [],
  };
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** An entry as it is kept: its type and what differs from the defaults. */
export function storedEntry(entry: AppearanceEntry): StoredEntry {
  const kept: StoredEntry = { type: entry.type };
  for (const key of Object.keys(
    ENTRY_DEFAULTS,
  ) as (keyof typeof ENTRY_DEFAULTS)[]) {
    if (entry.type === 'fill' && STROKE_ONLY.has(key)) continue;
    if (!same(entry[key], ENTRY_DEFAULTS[key])) {
      (kept as Record<string, unknown>)[key] = entry[key];
    }
  }
  return kept;
}

/**
 * An appearance as a layer keeps it: valid entries only (as many as
 * given), each its type and what differs from the defaults.
 */
export function normalizeAppearance(value: unknown): StoredEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(resolveEntry)
    .filter((entry): entry is AppearanceEntry => entry !== null)
    .map(storedEntry);
}

/**
 * The entries drawn, every value said, bottom first: those `behind` under
 * the object's own fill and outline, the others over them. In the list the
 * top one is drawn last, as Illustrator's Appearance panel has it.
 */
export function appearanceStack(value: unknown): {
  under: AppearanceEntry[];
  over: AppearanceEntry[];
} {
  const shown = normalizeAppearance(value)
    .map(resolveEntry)
    .filter((entry): entry is AppearanceEntry => !!entry && !entry.hidden)
    .reverse();
  return {
    under: shown.filter((entry) => entry.behind),
    over: shown.filter((entry) => !entry.behind),
  };
}

/**
 * An appearance with its lengths (widths, custom dashes, moves, effects) times
 * `factor`: what a unit changing size needs to keep them in pixels.
 */
export function scaleAppearance(value: unknown, factor: number): StoredEntry[] {
  return normalizeAppearance(
    normalizeAppearance(value).map((stored) => {
      const entry = resolveEntry(stored) as AppearanceEntry;
      return storedEntry({
        ...entry,
        width: entry.width * factor,
        dashes: entry.dashes.map((length) => length * factor),
        x: entry.x * factor,
        y: entry.y * factor,
        effects: scaleEffects(entry.effects, factor),
      });
    }),
  );
}

/**
 * An entry's paint across the object: a w×h box whose middle is at
 * (cx, cy), in pixels.
 */
export function appearanceFill(
  entry: AppearanceEntry,
  w: number,
  h: number,
  cx = 0,
  cy = 0,
): Fill {
  if (entry.paint === 'color') {
    return entry.color === 'transparent'
      ? { type: 'none' }
      : { type: 'color', color: entry.color };
  }
  const stops = gradientStops(entry.color, entry.stops, entry.end);
  if (entry.paint === 'radial') {
    return { type: 'radial', stops, rx: w / 2, ry: h / 2, cx, cy };
  }
  const line = gradientLine(w, h, entry.angle);
  return {
    type: 'linear',
    stops,
    x1: line.x1 + cx,
    y1: line.y1 + cy,
    x2: line.x2 + cx,
    y2: line.y2 + cy,
  };
}
