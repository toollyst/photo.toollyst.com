/*
 * Image Trace (Illustrator's): a picture traced into filled vector shapes,
 * by VTracer in the trace worker (`trace/vtracer.ts`, `trace-worker/`).
 * What a trace is asked for is a preset, and for the colored ones how many
 * colors; this file turns that into VTracer's options. Shared by the main
 * thread and the workers.
 */

/**
 * - `logo`: flat art with few colors, smooth curves.
 * - `sketch`: black and white, lines and ink, uneven light evened out.
 * - `photo`: a photograph as flat regions of color, as a poster.
 */
export const TRACE_PRESETS = ['logo', 'sketch', 'photo'] as const;
export type TracePreset = (typeof TRACE_PRESETS)[number];

/** The fewest colors a colored trace has; it has no most (Illustrator's full tone has hundreds of thousands). */
export const MIN_TRACE_COLORS = 2;

/** What a trace says when VTracer did not load (from the CDN). */
export const TRACER_UNAVAILABLE =
  'Couldn’t load the image tracer. Check your connection and try again.';

/** What a trace is asked for: a preset, and how many colors at most (not for `sketch`). */
export type TraceSettings = { preset: TracePreset; colors?: number };

/** Each preset's colors when none are asked for. */
export const TRACE_COLORS: Record<TracePreset, number | null> = {
  logo: 6,
  sketch: null,
  photo: 16,
};

/** VTracer's options (its `Options`), as far as a trace uses them. */
export type VtracerOptions = {
  clustering: 'color-cluster' | 'bw' | 'watershed';
  hierarchical: 'stacked' | 'cutout';
  mode: 'spline';
  filterSpeckle: number;
  simplify: number;
  maxColors?: number;
  /** The colors the shapes get (`#rrggbb`), in place of `maxColors`. */
  palette?: string[];
  adaptive?: boolean;
  watershedDetail?: number;
};

const colorsOf = (settings: TraceSettings, fallback: number) =>
  Math.round(Math.max(MIN_TRACE_COLORS, settings.colors ?? fallback));

/**
 * VTracer's options for a trace. Every preset cuts the picture into shapes
 * that never overlap (`cutout`), so the shapes of one color can be joined
 * into one path without changing what shows.
 */
export function traceOptions(settings: TraceSettings): VtracerOptions {
  const base = { hierarchical: 'cutout', mode: 'spline' } as const;
  switch (settings.preset) {
    case 'logo':
      return {
        ...base,
        clustering: 'color-cluster',
        maxColors: colorsOf(settings, TRACE_COLORS.logo ?? 6),
        filterSpeckle: 4,
        simplify: 1.5,
      };
    case 'sketch':
      return {
        ...base,
        clustering: 'bw',
        adaptive: true,
        filterSpeckle: 4,
        simplify: 1,
      };
    case 'photo':
      return {
        ...base,
        clustering: 'watershed',
        maxColors: colorsOf(settings, TRACE_COLORS.photo ?? 16),
        watershedDetail: 300,
        filterSpeckle: 8,
        simplify: 1,
      };
  }
}
