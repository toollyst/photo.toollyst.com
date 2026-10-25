/*
 * Illustrator's freeform gradient: colors put anywhere in an object's box,
 * each reaching out as far as its spread, blended smoothly between them.
 * In Points mode each stands alone; in Lines mode points joined into a
 * line (the same `line`, in order) color all along it, each segment going
 * from one point's color to the next. Every pixel mixes the colors by how
 * near it is to each point or segment, measured in its spread (inverse
 * distance, squared): a point's own color where it sits, the colors
 * meeting between. Mixed premultiplied, so a see-through point fades
 * rather than darkens. Pure: the points in, RGBA out.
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
};

/** How far a point reaches with no spread, and with all of it, as a share of the box's diagonal. */
const REACH = { least: 0.05, most: 1 };

/** `#rrggbb` or `#rrggbbaa` as 0–255 channels and alpha; anything else is clear. */
function rgbaOf(color: string): [number, number, number, number] {
  if (!/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) return [0, 0, 0, 0];
  const at = (i: number) => Number.parseInt(color.slice(i, i + 2), 16);
  return [at(1), at(3), at(5), color.length === 9 ? at(7) : 255];
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const round5 = (value: number) => Math.round(value * 100000) / 100000;

/** Points as kept: a place, a color, a spread; every one (Illustrator has no most). */
export function normalizeFreeformPoints(value: unknown): FreeformPoint[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== 'object' || item === null) return [];
    const { x, y, color, spread, line } = item as Record<string, unknown>;
    if (!finite(x) || !finite(y) || typeof color !== 'string') return [];
    return [
      {
        x: round5(Math.min(1, Math.max(0, x))),
        y: round5(Math.min(1, Math.max(0, y))),
        color,
        spread: finite(spread) ? Math.min(100, Math.max(0, spread)) : 50,
        ...(finite(line) && Number.isInteger(line) && line >= 0
          ? { line }
          : {}),
      },
    ];
  });
}

/** Point-pixels past which a field takes about half a second or more (500 points at 256 × 256). */
const SLOW_WORK = 3e7;

/** The longest side a fill's field is worked out at (`layers/paint.ts`): smooth enough to stretch. */
export const FREEFORM_SIDE = 256;

/** Whether a fill of `points` takes long enough to say so. */
export const freeformIsSlow = (points: readonly unknown[]) =>
  points.length * FREEFORM_SIDE * FREEFORM_SIDE > SLOW_WORK;

/**
 * The fill of a `width` × `height` picture of the box (RGBA bytes): each
 * pixel the points' and lines' colors mixed by nearness. Every point and
 * segment weighs on every pixel (the weight is never zero), so it is
 * points × pixels; the points sit in flat arrays and what one row shares
 * (each point's height off the row) is worked out once a row.
 */
export function freeformField(
  points: readonly FreeformPoint[],
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(width * height * 4);
  if (!points.length) return data;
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
      c: [r * alpha, g * alpha, b * alpha, alpha],
      reach:
        diagonal *
        (REACH.least + ((REACH.most - REACH.least) * point.spread) / 100),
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
  // Points: place, one over the reach squared, premultiplied color.
  const P = 7;
  const lp = new Float64Array(lone.length * P);
  lone.forEach((point, k) => {
    lp.set(
      [point.x, point.y, 1 / (point.reach * point.reach), ...point.c],
      k * P,
    );
  });
  // Segments: start, run, one over the run squared (0 for none), the
  // reach and color at each end.
  const S = 15;
  const sg = new Float64Array(segments.length * S);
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
      k * S,
    );
  });
  const nl = lone.length;
  const ns = segments.length;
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
        data[i] = r / weights / alpha;
        data[i + 1] = g / weights / alpha;
        data[i + 2] = b / weights / alpha;
      }
    }
  }
  return data;
}
