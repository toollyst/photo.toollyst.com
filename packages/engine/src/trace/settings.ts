/*
 * Image Trace (Illustrator's): a picture traced into filled vector shapes,
 * in the trace worker (`trace-worker/`, `trace/trace.ts`). What a trace is
 * asked for. Shared by the main thread and the workers.
 */

/**
 * - `logo`: flat art, its edges found finer than a pixel.
 * - `sketch`: lines and ink in black, uneven light evened out.
 * - `photo`: a photograph as flat regions of color, as a poster.
 */
export const TRACE_PRESETS = ['logo', 'sketch', 'photo'] as const;
export type TracePreset = (typeof TRACE_PRESETS)[number];

/** The fewest colors a colored trace has; it has no most (Illustrator's full tone has hundreds of thousands). */
export const MIN_TRACE_COLORS = 2;

/** What a trace is asked for. */
export type TraceSettings = {
  /** What the picture is. Left out: what it looks to be (`kind.ts`). */
  preset?: TracePreset;
  /** How many colors at most (not for `sketch`). Left out: as many as flat art has, or `TRACE_COLORS`. */
  colors?: number;
  /**
   * How closely it follows the picture, 0–100 (`TRACE_DETAIL`): fewer
   * points, or, past the middle, more of a large picture's own pixels, all
   * of them at 100.
   */
  detail?: number;
  /** Dots narrower than this many pixels are left out. Left out: `speckOf`. */
  speck?: number;
};

export const TRACE_DETAIL = 50;

/** Each preset's most colors when none are asked for. */
export const TRACE_COLORS: Record<TracePreset, number | null> = {
  logo: 16,
  sketch: null,
  photo: 16,
};

/** The longest side a picture is looked at with, at the middle detail and under: a photo's flat areas have no finer edges. */
export const TRACE_SIDE: Record<TracePreset, number> = {
  logo: 2400,
  sketch: 2400,
  photo: 1600,
};

/** How large a picture is looked at, as a share of its own size. */
export function traceScale(
  preset: TracePreset,
  width: number,
  height: number,
  detail: number = TRACE_DETAIL,
): number {
  const long = Math.max(width, height);
  const side = TRACE_SIDE[preset];
  if (long <= side) return 1;
  const more = Math.min(1, Math.max(0, (detail - TRACE_DETAIL) / 50));
  return (side / long) ** (1 - more);
}

/** How far a curve may lie from an edge, in the pixels looked at. */
export function traceTolerance(
  preset: TracePreset,
  detail: number = TRACE_DETAIL,
): number {
  const usual = preset === 'photo' ? 0.5 : 0.25;
  return usual * 2 ** ((TRACE_DETAIL - detail) / (detail < 50 ? 16 : 50));
}

/** The narrowest dot that is kept when none is said, in the picture's pixels. */
export function speckOf(
  preset: TracePreset,
  width: number,
  height: number,
): number {
  if (preset === 'logo') return 2;
  if (preset === 'sketch') return 3;
  return Math.max(3, Math.round(Math.sqrt(width * height) / 200));
}
