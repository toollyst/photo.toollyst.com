import { followsSwatch } from './paint-geometry';

/*
 * Illustrator's freeform gradient: colors put anywhere in an object's box,
 * each reaching out as far as its spread, blended smoothly between them.
 * In Points mode each stands alone; in Lines mode points joined into a
 * line (the same `line`, in order) color all along it, each segment going
 * from one point's color to the next. Every pixel mixes the colors by how
 * near it is to each point or segment, measured in its spread (inverse
 * distance, squared): a point's own color where it sits, the colors
 * meeting between. Mixed premultiplied, so a see-through point fades
 * rather than darkens. Pure: the points in, RGBA out. The GPU engine
 * works it out in floats at every pixel (`render/gpu/paint/paint.ts`, against
 * `freeformAt`); the 8-bit engine in bytes on a small grid, stretched.
 */

/**
 * A color at a place in the box (0–1), reaching out `spread` (0–100); on
 * line `line` with the other points of that number, in order.
 */
export type FreeformPoint = {
  x: number;
  y: number;
  color: string;
  spread: number;
  line?: number;
  /** The global swatch its color follows. */
  swatch?: string;
};

/** How far a point reaches with no spread, and with all of it, as a share of the box's diagonal. */
const REACH = { least: 0.05, most: 1 };

/** How far a point with this spread (0–100) reaches in a box this long corner to corner. */
export const freeformReach = (spread: number, diagonal: number) =>
  diagonal * (REACH.least + ((REACH.most - REACH.least) * spread) / 100);

/** The spread that reaches this far there, 0–100. */
export const freeformSpread = (reach: number, diagonal: number) =>
  Math.min(
    100,
    Math.max(
      0,
      ((reach / (diagonal || 1) - REACH.least) / (REACH.most - REACH.least)) *
        100,
    ),
  );

/** `#rrggbb` or `#rrggbbaa` as 0–255 channels and alpha; anything else is clear. */
function rgbaOf(color: string): [number, number, number, number] {
  if (!/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) return [0, 0, 0, 0];
  const at = (i: number) => Number.parseInt(color.slice(i, i + 2), 16);
  return [at(1), at(3), at(5), color.length === 9 ? at(7) : 255];
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const round5 = (value: number) => Math.round(value * 100000) / 100000;

/**
 * Points as kept: a place, a color, a spread; every one (Illustrator has no
 * most). `whole`: on the picture, not in a box: a crop leaves them past it,
 * their spread a larger share of what is left.
 */
export function normalizeFreeformPoints(
  value: unknown,
  whole = false,
): FreeformPoint[] {
  if (!Array.isArray(value)) return [];
  const place = (n: number) => round5(whole ? n : Math.min(1, Math.max(0, n)));
  const reach = (n: number) => Math.max(0, whole ? n : Math.min(100, n));
  return value.flatMap((item) => {
    if (typeof item !== 'object' || item === null) return [];
    const { x, y, color, spread, line, swatch } = item as Record<
      string,
      unknown
    >;
    if (!finite(x) || !finite(y) || typeof color !== 'string') return [];
    return [
      {
        x: place(x),
        y: place(y),
        color,
        spread: finite(spread) ? reach(spread) : 50,
        ...(finite(line) && Number.isInteger(line) && line >= 0
          ? { line }
          : {}),
        ...followsSwatch(swatch),
      },
    ];
  });
}

/** Point-pixels past which a field takes about half a second or more (500 points at 256 × 256). */
const SLOW_WORK = 3e7;
/** The same on the GPU, at every pixel: about half a second (1024 points over 24 MP on an M-series GPU). */
const GPU_SLOW_WORK = 2e10;

/** The longest side the 8-bit engine works a fill's field out at (`layers/paint.ts`), then stretches it. */
export const FREEFORM_SIDE = 256;

/**
 * Whether a fill of `points` takes long enough to say so: in the 8-bit
 * engine (its field `FREEFORM_SIDE` a side), or, given the `pixels` it
 * covers at most, in the GPU engine, which works it out at every pixel.
 */
export const freeformIsSlow = (points: readonly unknown[], pixels?: number) =>
  pixels === undefined
    ? points.length * FREEFORM_SIDE * FREEFORM_SIDE > SLOW_WORK
    : points.length * pixels > GPU_SLOW_WORK;

/** How many numbers a point alone takes in `FreeformSources.points`. */
export const FREEFORM_POINT = 7;
/** How many numbers a segment of a line takes in `FreeformSources.segments`. */
export const FREEFORM_SEGMENT = 15;

/**
 * The points and lines of a fill as a `width` × `height` box (in its
 * pixels) works them out, in flat arrays. Each point alone: its place,
 * one over its reach squared, its color premultiplied (0–1). Each
 * segment (each point of a line to the next): its start, its run, one
 * over the run squared (0 for none), the reach at each end, the color
 * at each end.
 */
export type FreeformSources = {
  points: Float64Array;
  segments: Float64Array;
};

/** The fill's `points` as a `width` × `height` box works them out (`FreeformSources`). */
export function freeformSources(
  points: readonly FreeformPoint[],
  width: number,
  height: number,
): FreeformSources {
  const diagonal = Math.hypot(width, height);
  type Source = {
    x: number;
    y: number;
    // Premultiplied.
    c: [number, number, number, number];
    reach: number;
    line?: number;
  };
  const each: Source[] = points.map((point) => {
    const [r, g, b, a] = rgbaOf(point.color);
    const alpha = a / 255;
    return {
      x: point.x * width,
      y: point.y * height,
      c: [(r / 255) * alpha, (g / 255) * alpha, (b / 255) * alpha, alpha],
      reach: freeformReach(point.spread, diagonal),
      line: point.line,
    };
  });
  // Lines: each point to the next of its line; a point alone stands alone.
  const segments: [Source, Source][] = [];
  const lone: Source[] = [];
  const lines = new Map<number, Source[]>();
  for (const point of each) {
    if (point.line === undefined) lone.push(point);
    else {
      const line = lines.get(point.line);
      if (line) line.push(point);
      else lines.set(point.line, [point]);
    }
  }
  for (const line of lines.values()) {
    if (line.length === 1) lone.push(line[0]);
    for (let i = 0; i + 1 < line.length; i++) {
      segments.push([line[i], line[i + 1]]);
    }
  }
  const lp = new Float64Array(lone.length * FREEFORM_POINT);
  lone.forEach((point, k) => {
    lp.set(
      [point.x, point.y, 1 / (point.reach * point.reach), ...point.c],
      k * FREEFORM_POINT,
    );
  });
  const sg = new Float64Array(segments.length * FREEFORM_SEGMENT);
  segments.forEach(([p, q], k) => {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const length2 = dx * dx + dy * dy;
    sg.set(
      [
        p.x,
        p.y,
        dx,
        dy,
        length2 > 0 ? 1 / length2 : 0,
        p.reach,
        q.reach,
        ...p.c,
        ...q.c,
      ],
      k * FREEFORM_SEGMENT,
    );
  });
  return { points: lp, segments: sg };
}

/**
 * The fill at a place (`px`, `py`, in the box's pixels as `sources` were
 * worked out for), straight RGBA 0–1, unrounded: the colors of every
 * point and segment, premultiplied, mixed by one over their nearness
 * (distance over reach) to the fourth. Clear with none.
 */
export function freeformAt(
  { points: lp, segments: sg }: FreeformSources,
  px: number,
  py: number,
): [number, number, number, number] {
  const P = FREEFORM_POINT;
  const S = FREEFORM_SEGMENT;
  let weights = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let o = 0; o < lp.length; o += P) {
    const ex = px - lp[o];
    const ey = py - lp[o + 1];
    const n = (ex * ex + ey * ey) * lp[o + 2];
    const w = 1 / (n * n + 1e-9);
    weights += w;
    r += lp[o + 3] * w;
    g += lp[o + 4] * w;
    b += lp[o + 5] * w;
    a += lp[o + 6] * w;
  }
  for (let o = 0; o < sg.length; o += S) {
    // The nearest place on the segment, and the colors mixed there.
    const ex = px - sg[o];
    const ey = py - sg[o + 1];
    const dx = sg[o + 2];
    const dy = sg[o + 3];
    const t = Math.min(1, Math.max(0, (ex * dx + ey * dy) * sg[o + 4]));
    const u = 1 - t;
    const fx = ex - t * dx;
    const fy = ey - t * dy;
    const reach = sg[o + 5] * u + sg[o + 6] * t;
    const n = (fx * fx + fy * fy) / (reach * reach);
    const w = 1 / (n * n + 1e-9);
    weights += w;
    r += (sg[o + 7] * u + sg[o + 11] * t) * w;
    g += (sg[o + 8] * u + sg[o + 12] * t) * w;
    b += (sg[o + 9] * u + sg[o + 13] * t) * w;
    a += (sg[o + 10] * u + sg[o + 14] * t) * w;
  }
  if (!weights) return [0, 0, 0, 0];
  const alpha = a / weights;
  if (!(alpha > 0)) return [0, 0, 0, 0];
  const k = 1 / (weights * alpha);
  return [r * k, g * k, b * k, alpha];
}

/**
 * The fill of a `width` × `height` picture of the box (RGBA bytes): each
 * pixel the points' and lines' colors mixed by nearness (`freeformAt`,
 * rounded to bytes). Every point and segment weighs on every pixel (the
 * weight is never zero), so it is points × pixels; what one row shares
 * (each point's height off the row) is worked out once a row.
 */
export function freeformField(
  points: readonly FreeformPoint[],
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(width * height * 4);
  if (!points.length) return data;
  const { points: lp, segments: sg } = freeformSources(points, width, height);
  const P = FREEFORM_POINT;
  const S = FREEFORM_SEGMENT;
  const nl = lp.length / P;
  const ns = sg.length / S;
  // Each point's height off the row, squared.
  const rowDy2 = new Float64Array(nl);
  for (let y = 0; y < height; y++) {
    const py = y + 0.5;
    for (let k = 0; k < nl; k++) rowDy2[k] = (py - lp[k * P + 1]) ** 2;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      let weights = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0, o = 0; k < nl; k++, o += P) {
        const ex = px - lp[o];
        const n = (ex * ex + rowDy2[k]) * lp[o + 2];
        const w = 1 / (n * n + 1e-9);
        weights += w;
        r += lp[o + 3] * w;
        g += lp[o + 4] * w;
        b += lp[o + 5] * w;
        a += lp[o + 6] * w;
      }
      for (let k = 0, o = 0; k < ns; k++, o += S) {
        // The nearest place on the segment, and the colors mixed there.
        const ex = px - sg[o];
        const ey = py - sg[o + 1];
        const dx = sg[o + 2];
        const dy = sg[o + 3];
        const along = (ex * dx + ey * dy) * sg[o + 4];
        const t = Math.min(1, Math.max(0, along));
        const u = 1 - t;
        const fx = ex - t * dx;
        const fy = ey - t * dy;
        const reach = sg[o + 5] * u + sg[o + 6] * t;
        const n = (fx * fx + fy * fy) / (reach * reach);
        const w = 1 / (n * n + 1e-9);
        weights += w;
        r += (sg[o + 7] * u + sg[o + 11] * t) * w;
        g += (sg[o + 8] * u + sg[o + 12] * t) * w;
        b += (sg[o + 9] * u + sg[o + 13] * t) * w;
        a += (sg[o + 10] * u + sg[o + 14] * t) * w;
      }
      const i = (y * width + x) * 4;
      const alpha = a / weights;
      data[i + 3] = alpha * 255;
      if (alpha > 0) {
        const k = 255 / (weights * alpha);
        data[i] = r * k;
        data[i + 1] = g * k;
        data[i + 2] = b * k;
      }
    }
  }
  return data;
}
