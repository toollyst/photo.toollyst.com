import type { FreeformPoint } from './freeform-gradient';
import {
  alphaOf,
  type Between,
  channels,
  type GradientStop,
  hexOf,
  mixedStops,
} from './gradient-mix';
import { noiseGradientOf, noiseStops } from './noise-gradient';
import { PATTERNS, type PatternName } from './pattern';
import {
  type PatternTiling,
  patternArtOf,
  patternTilingOf,
} from './pattern-tiling';

export type { Between, GradientStop } from './gradient-mix';

/*
 * How filled and outlined artwork (shapes, paths) paints, worked out once
 * for every way it is drawn: the canvas (`layers/paint.ts`), SVG
 * (`svg/vectors.ts`) and PDF (`pdf/vectors.ts`) all draw what these say, so
 * they agree. Plain math, in pixels around the box's middle (0, 0).
 */

/**
 * A color part of the way along a gradient, between its start color and
 * its end color, as a layer keeps it: `at` 0–100 (%), the color `#rrggbb`,
 * `#rrggbbaa` or `transparent`; `swatch`: the global swatch it follows.
 */
export type ColorStop = { at: number; color: string; swatch?: string };

/** `#rrggbb`, or `#rrggbbaa` for one that shows through. */
const HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** The global swatch a color in a list follows, as it is kept there: only when there is one. */
export const followsSwatch = (swatch: unknown): { swatch?: string } =>
  typeof swatch === 'string' && swatch ? { swatch } : {};

const isStop = (value: unknown): value is ColorStop => {
  if (typeof value !== 'object' || value === null) return false;
  const { at, color } = value as Record<string, unknown>;
  return (
    Number.isFinite(at) &&
    typeof color === 'string' &&
    (HEX.test(color) || color === 'transparent')
  );
};

/**
 * Stops as they are kept: valid ones only, `at` within 0–100 to a tenth,
 * colors in lower case, as many as given. Their order stays as given
 * (a list being edited does not jump about); a gradient sorts them when
 * drawn (`gradientStops`).
 */
export function normalizeStops(value: unknown): ColorStop[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isStop).map((stop) => ({
    at: Math.round(Math.min(100, Math.max(0, stop.at)) * 10) / 10,
    color: stop.color.toLowerCase(),
    ...followsSwatch(stop.swatch),
  }));
}

/**
 * A gradient's colors from its start color, the stops between and its end
 * color, in order along it (0–1). Stops at the same place keep their
 * order: the color changes there at once.
 */
export function gradientStops(
  from: string,
  between: readonly ColorStop[] | undefined,
  to: string,
  how: Between | string = 'plain',
): GradientStop[] {
  const middle = normalizeStops(between)
    .map((stop) => ({ at: stop.at / 100, color: stop.color }))
    // A stable sort: stops at one place keep their order.
    .sort((a, b) => a.at - b.at);
  const stops = [{ at: 0, color: from }, ...middle, { at: 1, color: to }];
  return mixedStops(stops, how);
}

/** One of the stops' own colors at `at`, or the two either side mixed (0–255 channels, unrounded). */
function mixAt(stops: readonly GradientStop[], at: number): string | number[] {
  const after = stops.findIndex((stop) => stop.at > at);
  if (after <= 0) {
    return (after === 0 ? stops[0] : stops[stops.length - 1])?.color ?? '';
  }
  const a = stops[after - 1];
  const b = stops[after];
  if (a.color === 'transparent' || b.color === 'transparent') {
    return a.color === 'transparent' ? b.color : a.color;
  }
  const t = (at - a.at) / (b.at - a.at);
  const from = a.rgb ?? channels(a.color);
  const to = b.rgb ?? channels(b.color);
  return from.map((channel, i) => channel + (to[i] - channel) * t);
}

/**
 * A gradient's color `at` 0–1 of the way along its stops (`gradientStops`),
 * mixed evenly between the two either side; a see-through one gives way
 * to the other, as the canvas mixes them. `transparent` where neither
 * shows.
 */
export function colorAt(stops: readonly GradientStop[], at: number): string {
  const mixed = mixAt(stops, at);
  if (typeof mixed === 'string') return mixed;
  const alpha = alphaAt(stops, at);
  return hexOf(mixed, alpha);
}

/** How much of the gradient shows at `at`, between two stops that both have a color. */
function alphaAt(stops: readonly GradientStop[], at: number): number {
  const after = stops.findIndex((stop) => stop.at > at);
  const a = stops[after - 1];
  const b = stops[after];
  const t = (at - a.at) / (b.at - a.at);
  return alphaOf(a.color) + (alphaOf(b.color) - alphaOf(a.color)) * t;
}

/** `colorAt` as 0–255 channels, unrounded (its color without alpha); null where nothing shows. */
export function channelsAt(
  stops: readonly GradientStop[],
  at: number,
): number[] | null {
  const mixed = mixAt(stops, at);
  if (typeof mixed !== 'string') return mixed;
  return mixed && mixed !== 'transparent' ? channels(mixed) : null;
}

/**
 * A gradient from a file's stops (SVG's: in order, 0–1) as a layer keeps
 * it: its start and end colors and the stops between (`fill`, `fillEnd`,
 * `fillStops`). Before the first stop is the first's color and after the
 * last the last's, as files draw them.
 */
export function stopsAsEnds(stops: readonly GradientStop[]): {
  from: string;
  to: string;
  stops: ColorStop[];
} {
  const first = stops[0]?.color ?? 'transparent';
  const last = stops[stops.length - 1]?.color ?? first;
  return {
    from: stops.filter((stop) => stop.at <= 0).at(-1)?.color ?? first,
    to: stops.find((stop) => stop.at >= 1)?.color ?? last,
    stops: normalizeStops(
      stops
        .filter((stop) => stop.at > 0 && stop.at < 1)
        .map((stop) => ({ at: stop.at * 100, color: stop.color })),
    ),
  };
}

/**
 * A gradient's stops as SVG and PDF paint them: a color and how much of it
 * shows (0 or 1) each. They mix colors as they are, not by how much shows
 * as the canvas does, so a see-through stop takes the color of its nearest
 * colored stops and a fade does not darken through black. Between two
 * colors it takes both, one each side. A `#rrggbbaa` stop (a noise
 * gradient's) shows its color that much.
 */
export function paintStops(
  stops: readonly GradientStop[],
): (GradientStop & { alpha: number })[] {
  const nearest = (index: number, step: number) => {
    for (let i = index; i >= 0 && i < stops.length; i += step) {
      if (stops[i].color !== 'transparent') return stops[i].color.slice(0, 7);
    }
    return null;
  };
  return stops.flatMap((stop, index) => {
    if (stop.color !== 'transparent') {
      // `#rrggbbaa`: its color, and how much of it shows.
      return [
        { ...stop, color: stop.color.slice(0, 7), alpha: alphaOf(stop.color) },
      ];
    }
    const before = nearest(index, -1);
    const after = nearest(index, 1);
    const colors =
      before && after && before !== after
        ? [before, after]
        : [before ?? after ?? '#000000'];
    return colors.map((color) => ({ at: stop.at, color, alpha: 0 }));
  });
}

/**
 * A gradient's stops as numbers (`paintStops`), five a stop: where it is
 * (0–1), then its straight red, green, blue and alpha, 0–1. What a GPU
 * pass reads the gradient from, and `paintAt` too.
 */
export function paintStopValues(stops: readonly GradientStop[]): Float32Array {
  const painted = paintStops(stops);
  const values = new Float32Array(painted.length * 5);
  painted.forEach((stop, i) => {
    const [r, g, b] = stop.rgb ?? channels(stop.color);
    values.set([stop.at, r / 255, g / 255, b / 255, stop.alpha], i * 5);
  });
  return values;
}

/**
 * A gradient's straight RGBA (0–1) `at` 0–1 along it, from
 * `paintStopValues`: its stops' colors and alphas mixed straight, as the
 * canvas mixes them; the first stop's before it, the last's after.
 */
export function paintAt(
  values: Float32Array,
  at: number,
): [number, number, number, number] {
  const count = values.length / 5;
  let after = 0;
  while (after < count && values[after * 5] <= at) after++;
  const stop = (i: number) =>
    [1, 2, 3, 4].map((k) => values[i * 5 + k]) as [
      number,
      number,
      number,
      number,
    ];
  if (after === 0) return stop(0);
  if (after === count) return stop(count - 1);
  const a = stop(after - 1);
  const b = stop(after);
  const from = values[(after - 1) * 5];
  const t = (at - from) / (values[after * 5] - from);
  return [0, 1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t) as [
    number,
    number,
    number,
    number,
  ];
}

/** What fills a w×h box. */
export type Fill =
  | { type: 'none' }
  | { type: 'color'; color: string }
  | {
      type: 'linear';
      /** Its colors along it, the start at 0 and the end at 1. */
      stops: GradientStop[];
      /** From the first point to the second, across the box. */
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      type: 'radial';
      /** Its colors from the middle (0) out (1). */
      stops: GradientStop[];
      /** From the middle out to an ellipse touching the box's sides. */
      rx: number;
      ry: number;
      /** The middle, when not at 0, 0. */
      cx?: number;
      cy?: number;
      /**
       * Where the first color is (the focal point), from the middle, as a
       * share of the way to the edge each way; the middle when left out.
       */
      fx?: number;
      fy?: number;
    }
  | {
      /** Round its middle from `angle` on, or in squares turned to it, out to `reach` pixels. */
      type: 'angle' | 'diamond';
      stops: GradientStop[];
      cx: number;
      cy: number;
      /** Degrees, clockwise: where its first color meets its last, or a corner of the squares. */
      angle: number;
      reach: number;
    }
  | {
      type: 'freeform';
      /** Colors at places in the box (0–1), blended by nearness (`core/freeform-gradient`). */
      points: FreeformPoint[];
      /** The box, centred on 0, 0. */
      width: number;
      height: number;
    }
  | {
      type: 'pattern';
      name: PatternName;
      /** Where the pattern is, and between. */
      color: string;
      background: string;
      /** How wide one repeat is, in pixels. */
      side: number;
      /** Degrees, clockwise, about where a repeat starts. */
      angle: number;
      /** Where a repeat starts: the box's top left corner. */
      x: number;
      y: number;
      /** How far it is moved from there, in shares of one repeat. */
      shift?: { x: number; y: number };
      /**
       * A pattern of artwork: the layer it repeats (by id), how, and
       * (once the renderer has found it) that layer as drawn. `side` is
       * then its width.
       */
      art?: string;
      tiling?: PatternTiling;
      artwork?: PatternArtwork | null;
    };

/**
 * A pattern's artwork as drawn: where it is (pixels of the picture), and
 * a picture of it cut to there, or its outlines (`layers/brushes`'
 * `ArtMark`s) to paint at any size.
 */
export type PatternArtwork = {
  bounds: { x: number; y: number; width: number; height: number };
  picture?: CanvasImageSource & { width: number; height: number };
  marks?: readonly unknown[];
};

/** A layer's fill props, as shapes and paths have them. */
export type FillProps = {
  fillStyle: string;
  fill: string;
  fillEnd: string;
  /** The colors between the two: none for a two-color gradient. */
  fillStops?: readonly ColorStop[];
  fillAngle: number;
  /** How its colors are mixed (`Between`); `plain` when not said. */
  fillBetween?: string;
  /** Where along its line a linear gradient starts and ends, %: 0 and 100 when not said. */
  fillFrom?: number;
  fillTo?: number;
  /** A gradient fill's type: noise reads its settings under `fillGradient` (`core/noise-gradient`). */
  fillGradientType?: string;
  /** A radial fill's middle (% of the box), size (% of the ellipse) and focal point (% toward the edge). */
  fillCenterX?: number;
  fillCenterY?: number;
  fillRadius?: number;
  fillFocusX?: number;
  fillFocusY?: number;
  /** Whether a radial fill is a circle, its size a share of the box's longer side, not the ellipse in the box. */
  fillRound?: boolean;
  /** A freeform gradient's colors at places in the box. */
  fillPoints?: readonly FreeformPoint[];
  /** A pattern fill's: its pattern, background, size (% of `short`) and angle. */
  fillPattern?: string;
  fillPatternBackground?: string;
  fillPatternSize?: number;
  fillPatternAngle?: number;
  fillPatternX?: number;
  fillPatternY?: number;
  /** A pattern of artwork's: the layer (or the picture), its tile type, brick offset and the space between. */
  fillPatternArt?: string;
  fillPatternImage?: string;
  fillPatternTile?: string;
  fillPatternOffset?: string;
  fillPatternGapX?: number;
  fillPatternGapY?: number;
};

/**
 * The line a gradient runs along, across a w×h box centred on 0,0 at
 * `angle` degrees (0: left to right): far enough each way to reach the
 * box's corners, or from one share of that to another (`from`, `to`, 0–1).
 */
export function gradientLine(
  w: number,
  h: number,
  angle: number,
  from = 0,
  to = 1,
) {
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const reach = Math.abs((w / 2) * cos) + Math.abs((h / 2) * sin);
  const [start, end] = [from * 2 - 1, to * 2 - 1];
  return {
    x1: start * reach * cos,
    y1: start * reach * sin,
    x2: end * reach * cos,
    y2: end * reach * sin,
  };
}

/** From the middle of a `width` × `height` box to its edge, `radians` from the right: how far Photoshop's gradients run. */
export const lineToEdge = (width: number, height: number, radians: number) =>
  0.5 /
  Math.max(
    Math.abs(Math.cos(radians)) / Math.max(width, 1),
    Math.abs(Math.sin(radians)) / Math.max(height, 1),
  );

/** Stops as a gradient runs from its middle both ways: the first there, the last at 0 and 1. */
const mirrored = (stops: readonly GradientStop[]): GradientStop[] => [
  ...stops.map((stop) => ({ ...stop, at: 0.5 - stop.at / 2 })).reverse(),
  ...stops.map((stop) => ({ ...stop, at: 0.5 + stop.at / 2 })),
];

/**
 * The fill of a w×h box by its props; a pattern's size is a share of
 * `short`, the picture's shorter side.
 */
export function fillOf(
  props: FillProps,
  w: number,
  h: number,
  short = Math.min(w, h),
): Fill {
  const noise =
    props.fillGradientType === 'noise'
      ? noiseGradientOf(
          props as unknown as Record<string, unknown>,
          'fillGradient',
        )
      : null;
  const stops = () =>
    noise
      ? noiseStops(noise)
      : gradientStops(
          props.fill,
          props.fillStops,
          props.fillEnd,
          props.fillBetween,
        );
  if (props.fillStyle === 'pattern') {
    const name = PATTERNS.find((each) => each === props.fillPattern) ?? 'dots';
    const art = patternArtOf(props);
    return {
      type: 'pattern',
      name,
      ...(art ? { art, tiling: patternTilingOf(props) } : {}),
      color: props.fill,
      background: props.fillPatternBackground ?? 'transparent',
      side: Math.max(1, (short * (props.fillPatternSize ?? 5)) / 100),
      angle: props.fillPatternAngle ?? 0,
      x: -w / 2,
      y: -h / 2,
      ...(props.fillPatternX || props.fillPatternY
        ? {
            shift: {
              x: (props.fillPatternX ?? 0) / 100,
              y: (props.fillPatternY ?? 0) / 100,
            },
          }
        : {}),
    };
  }
  if (props.fillStyle === 'gradient') {
    return {
      type: 'linear',
      stops: stops(),
      ...gradientLine(
        w,
        h,
        props.fillAngle,
        (props.fillFrom ?? 0) / 100,
        (props.fillTo ?? 100) / 100,
      ),
    };
  }
  const reach = (props.fillRadius ?? 100) / 100;
  const cx = ((props.fillCenterX ?? 50) / 100 - 0.5) * w;
  const cy = ((props.fillCenterY ?? 50) / 100 - 0.5) * h;
  // A circle's radius, and how far the kinds that have no ellipse run.
  const round = Math.max(1e-3, (Math.max(w, h) / 2) * reach);
  if (props.fillStyle === 'reflected') {
    // Its first color in the middle, its last at both ends.
    const rad = (props.fillAngle * Math.PI) / 180;
    const [dx, dy] = [Math.cos(rad) * round, Math.sin(rad) * round];
    return {
      type: 'linear',
      stops: mirrored(stops()),
      x1: cx - dx,
      y1: cy - dy,
      x2: cx + dx,
      y2: cy + dy,
    };
  }
  if (props.fillStyle === 'angle' || props.fillStyle === 'diamond') {
    return {
      type: props.fillStyle,
      stops: stops(),
      cx,
      cy,
      angle: props.fillAngle,
      reach: round,
    };
  }
  if (props.fillStyle === 'freeform') {
    const points = props.fillPoints?.length
      ? [...props.fillPoints]
      : // None yet: the fill and the gradient end, corner to corner.
        [
          { x: 0.2, y: 0.2, color: props.fill, spread: 50 },
          { x: 0.8, y: 0.8, color: props.fillEnd, spread: 50 },
        ];
    return { type: 'freeform', points, width: w, height: h };
  }
  if (props.fillStyle === 'radial') {
    // Inside the edge, or the gradient turns inside out.
    let fx = (props.fillFocusX ?? 0) / 100;
    let fy = (props.fillFocusY ?? 0) / 100;
    const out = Math.hypot(fx, fy);
    if (out > 0.99) {
      fx *= 0.99 / out;
      fy *= 0.99 / out;
    }
    return {
      type: 'radial',
      stops: stops(),
      rx: props.fillRound ? round : (w / 2) * reach,
      ry: props.fillRound ? round : (h / 2) * reach,
      ...(cx || cy ? { cx, cy } : {}),
      ...(fx || fy ? { fx, fy } : {}),
    };
  }
  return props.fill === 'transparent'
    ? { type: 'none' }
    : { type: 'color', color: props.fill };
}

/**
 * Dashed or dotted lines `width` wide: the dash lengths (null: solid) and
 * the cap they need. Dots are near-zero dashes with round caps.
 */
export function dashPattern(
  dash: string,
  width: number,
): { dashes: number[] | null; round: boolean } {
  if (dash === 'dashed')
    return { dashes: [width * 3, width * 2], round: false };
  if (dash === 'dotted') return { dashes: [0.001, width * 2], round: true };
  return { dashes: null, round: false };
}
