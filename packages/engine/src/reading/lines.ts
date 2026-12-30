/*
 * Lines of text in a picture, from what the text model says of each pixel:
 * how surely it is in the middle of a line. Pure.
 */

type XY = { x: number; y: number };

/** A line of text: a box turned by `angle` (degrees, clockwise) about its middle. */
export type TextBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
};

/** What makes a line of the model's answer, as its own settings have it. */
export type LineRules = {
  /** How sure a pixel is, to be in a line. */
  inside: number;
  /** How sure a line's pixels are on the whole, to be one. */
  sure: number;
  /** The model answers with a line's middle alone: how far it is grown, by its area over its outline. */
  grow: number;
  /** The least a side of that middle is, in pixels of the answer. */
  least: number;
};

const cross = (o: XY, a: XY, b: XY) =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** The convex outline of points that are sorted by y, then x. */
function hullOf(points: readonly XY[]): XY[] {
  if (points.length < 3) return [...points];
  const half = (sorted: readonly XY[]) => {
    const out: XY[] = [];
    for (const at of sorted) {
      while (
        out.length > 1 &&
        cross(out[out.length - 2], out[out.length - 1], at) <= 0
      )
        out.pop();
      out.push(at);
    }
    out.pop();
    return out;
  };
  return [...half(points), ...half([...points].reverse())];
}

/** The smallest box round the outline, turned as one of its edges is; the long side along the text. */
function boxRound(hull: readonly XY[]): TextBox {
  let best: TextBox | null = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    if (!long) continue;
    const ux = (b.x - a.x) / long;
    const uy = (b.y - a.y) / long;
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const at of hull) {
      const along = at.x * ux + at.y * uy;
      const across = at.y * ux - at.x * uy;
      left = Math.min(left, along);
      right = Math.max(right, along);
      top = Math.min(top, across);
      bottom = Math.max(bottom, across);
    }
    const width = right - left;
    const height = bottom - top;
    if (best && width * height >= best.width * best.height) continue;
    const [mx, my] = [(left + right) / 2, (top + bottom) / 2];
    best = {
      x: mx * ux - my * uy,
      y: mx * uy + my * ux,
      width,
      height,
      angle: (Math.atan2(uy, ux) * 180) / Math.PI,
    };
  }
  return best ?? { ...hull[0], width: 0, height: 0, angle: 0 };
}

/** The same box, named so that its text reads from left to right: turned by at most 45° when that leaves it as wide as it is tall, up to 90° for a column. */
function upright(box: TextBox): TextBox {
  let { width, height, angle } = box;
  if (height > width) {
    [width, height] = [height, width];
    angle += 90;
  }
  angle = ((((angle + 90) % 180) + 180) % 180) - 90;
  return { ...box, width, height, angle };
}

/** The lines in the model's answer, `sure` 0–1 of each pixel, in the answer's own pixels, from the top. */
export function textLines(
  sure: ArrayLike<number>,
  width: number,
  height: number,
  rules: LineRules,
): (TextBox & { score: number })[] {
  const seen = new Uint8Array(width * height);
  const waiting = new Int32Array(width * height);
  const found: (TextBox & { score: number })[] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || sure[start] <= rules.inside) continue;
    let count = 1;
    let total = 0;
    waiting[0] = start;
    seen[start] = 1;
    // Its outline is all a box needs: the ends of each row.
    const rows = new Map<number, [number, number]>();
    for (let next = 0; next < count; next++) {
      const at = waiting[next];
      const x = at % width;
      const y = (at - x) / width;
      total += sure[at];
      const row = rows.get(y);
      if (!row) rows.set(y, [x, x]);
      else if (x < row[0]) row[0] = x;
      else if (x > row[1]) row[1] = x;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const to = ny * width + nx;
          if (seen[to] || sure[to] <= rules.inside) continue;
          seen[to] = 1;
          waiting[count++] = to;
        }
      }
    }
    const score = total / count;
    if (score < rules.sure) continue;
    const points = [...rows]
      .sort(([a], [b]) => a - b)
      .flatMap(([y, [left, right]]) => [
        { x: left, y },
        { x: right + 1, y },
        { x: left, y: y + 1 },
        { x: right + 1, y: y + 1 },
      ])
      .sort((a, b) => a.y - b.y || a.x - b.x);
    const box = boxRound(hullOf(points));
    if (Math.min(box.width, box.height) < rules.least) continue;
    const grown =
      (box.width * box.height * rules.grow) / (box.width + box.height);
    found.push({
      ...upright({
        ...box,
        width: box.width + grown,
        height: box.height + grown,
      }),
      score,
    });
  }
  return found.sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Boxes as tall as each other, one going on right after the other within this much of their height, are one line set wide. */
const ON = 0.9;

/** The lines with those the model cut at a wide space put together again. */
export function joined<Line extends TextBox>(lines: readonly Line[]): Line[] {
  const all = lines.map((line) => ({ ...line }));
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    const turn = (a.angle * Math.PI) / 180;
    const next = all.findIndex((b, j) => {
      if (j === i || Math.abs(a.angle - b.angle) > 4) return false;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const along = dx * Math.cos(turn) + dy * Math.sin(turn);
      const across = dy * Math.cos(turn) - dx * Math.sin(turn);
      const high = Math.min(a.height, b.height);
      const gap = along - (a.width + b.width) / 2;
      return (
        along > 0 &&
        gap < high * ON &&
        gap > -high &&
        Math.abs(across) < high * 0.25 &&
        high > Math.max(a.height, b.height) * 0.72
      );
    });
    if (next < 0) continue;
    const b = all[next];
    // From the start of one to the end of the other.
    const end = (box: TextBox, way: 1 | -1) => ({
      x: box.x + (way * box.width * Math.cos(turn)) / 2,
      y: box.y + (way * box.width * Math.sin(turn)) / 2,
    });
    const [from, to] = [end(a, -1), end(b, 1)];
    all[i] = {
      ...a,
      x: (from.x + to.x) / 2,
      y: (from.y + to.y) / 2,
      width: Math.hypot(to.x - from.x, to.y - from.y),
      height: Math.max(a.height, b.height),
      angle: (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI,
    };
    all.splice(next, 1);
    // It may go on again.
    i = next < i ? i - 2 : i - 1;
  }
  return all;
}
