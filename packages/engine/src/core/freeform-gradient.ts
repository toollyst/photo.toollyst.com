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

/** The most points one fill holds. */
export const MAX_FREEFORM_POINTS = 32;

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

/** Points as kept: a place, a color, a spread; at most `MAX_FREEFORM_POINTS`. */
export function normalizeFreeformPoints(value: unknown): FreeformPoint[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item) => {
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
    })
    .slice(0, MAX_FREEFORM_POINTS);
}

/**
 * The fill of a `width` × `height` picture of the box (RGBA bytes): each
 * pixel the points' and lines' colors mixed by nearness.
 */
export function freeformField(
  points: readonly FreeformPoint[],
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(width * height * 4);
  if (!points.length) return data;
  const diagonal = Math.hypot(width, height);
  const each = points.map((point) => {
    const [r, g, b, a] = rgbaOf(point.color);
    const alpha = a / 255;
    const reach =
      diagonal *
      (REACH.least + ((REACH.most - REACH.least) * point.spread) / 100);
    return {
      x: point.x * width,
      y: point.y * height,
      // Premultiplied.
      r: r * alpha,
      g: g * alpha,
      b: b * alpha,
      a: alpha,
      reach,
      line: point.line,
    };
  });
  type Source = (typeof each)[number];
  // Lines: each point to the next of its line; a point alone stands alone.
  const segments: [Source, Source][] = [];
  const lone: Source[] = [];
  const lines = new Map<number, Source[]>();
  for (const point of each) {
    if (point.line === undefined) lone.push(point);
    else lines.set(point.line, [...(lines.get(point.line) ?? []), point]);
  }
  for (const line of lines.values()) {
    if (line.length === 1) lone.push(line[0]);
    for (let i = 0; i + 1 < line.length; i++) {
      segments.push([line[i], line[i + 1]]);
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let weights = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const add = (
        d2: number,
        reach: number,
        cr: number,
        cg: number,
        cb: number,
        ca: number,
      ) => {
        const n = d2 / (reach * reach);
        const w = 1 / (n * n + 1e-9);
        weights += w;
        r += cr * w;
        g += cg * w;
        b += cb * w;
        a += ca * w;
      };
      for (const point of lone) {
        add(
          (px - point.x) ** 2 + (py - point.y) ** 2,
          point.reach,
          point.r,
          point.g,
          point.b,
          point.a,
        );
      }
      for (const [p, q] of segments) {
        // The nearest place on the segment, and the colors mixed there.
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const length2 = dx * dx + dy * dy;
        const t =
          length2 > 0
            ? Math.min(
                1,
                Math.max(0, ((px - p.x) * dx + (py - p.y) * dy) / length2),
              )
            : 0;
        const u = 1 - t;
        add(
          (px - (p.x + t * dx)) ** 2 + (py - (p.y + t * dy)) ** 2,
          p.reach * u + q.reach * t,
          p.r * u + q.r * t,
          p.g * u + q.g * t,
          p.b * u + q.b * t,
          p.a * u + q.a * t,
        );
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
