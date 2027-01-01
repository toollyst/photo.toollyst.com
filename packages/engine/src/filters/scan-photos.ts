/*
 * The photos laid on a scanner's glass, found in the one picture it made:
 * each a rectangle turned a little. What lies there is whatever isn't the
 * lid behind it; each thing's straight edges are then followed along all
 * four of its sides, so a corner that is torn or as pale as the lid doesn't
 * turn it.
 */

/** RGBA, 0–255, row by row. */
export type Scan = {
  width: number;
  height: number;
  data: ArrayLike<number>;
};

/** A photo on a scan, in the scan's pixels: its middle, its sides and how far it is turned clockwise, −45 to 45°. */
export type ScannedPhoto = {
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
};

type XY = { x: number; y: number };

/** No photo is smaller than this share of the scan, nor narrower than this share of its long side. */
const LEAST_AREA = 0.004;
const LEAST_SIDE = 0.035;
/** What differs from the lid by fewer levels is the lid's own shade. */
const LEAST_LEVELS = 7;
/** A thing that fills less of its rectangle than this may be photos that touch. */
const FULL = 0.86;

const RADIANS = Math.PI / 180;

/** How each pixel differs from the lid, in levels, and how many levels are still the lid. */
function unlikeLid({ width, height, data }: Scan): {
  unlike: Float32Array;
  least: number;
} {
  const at = (x: number, y: number) => (y * width + x) * 4;
  // The lid is what most of the scan's edge shows, a little way in too:
  // the outermost lines are often the lid's own rim.
  const long = Math.max(width, height);
  const counts = new Map<number, number>();
  const edge: number[] = [];
  for (const inset of [0.002, 0.012, 0.03].map((s) => Math.round(s * long))) {
    for (let x = inset; x < width - inset; x++) {
      edge.push(at(x, inset), at(x, height - 1 - inset));
    }
    for (let y = inset; y < height - inset; y++) {
      edge.push(at(inset, y), at(width - 1 - inset, y));
    }
  }
  const binOf = (i: number) =>
    ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
  for (const i of edge) {
    const bin = binOf(i);
    counts.set(bin, (counts.get(bin) ?? 0) + 1);
  }
  let [most, lid] = [0, 0];
  for (const [bin, count] of counts)
    if (count > most) [most, lid] = [count, bin];
  const color = [lid >> 8, (lid >> 4) & 15, lid & 15].map((c) => c * 16 + 8);

  // Its shade runs a little from side to side: a plane through each channel,
  // laid again on what the last one took for the lid.
  // By the scan's edge first, where little else lies: paper nearly as white
  // as the lid isn't taken for it.
  let planes = color.map((c) => [c, 0, 0]);
  let noise = 4;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 40000)));
  const all: number[] = [];
  for (let y = step >> 1; y < height; y += step) {
    for (let x = step >> 1; x < width; x += step) all.push(at(x, y));
  }
  const rounds: [number[], number][] = [
    [edge, 20],
    [edge, 10],
    [edge, 0],
    [all, 0],
    [all, 0],
  ];
  for (const [places, far] of rounds) {
    const reach = far || Math.max(4, noise * 3);
    const sums = planes.map(() => new Float64Array(9));
    let [off, seen] = [0, 0];
    for (const i of places) {
      const p = i / 4;
      const [u, v] = [
        (p % width) / width - 0.5,
        Math.floor(p / width) / height - 0.5,
      ];
      let worst = 0;
      for (let c = 0; c < 3; c++) {
        const [a, b, d] = planes[c];
        worst = Math.max(worst, Math.abs(data[i + c] - a - b * u - d * v));
      }
      if (worst > reach) continue;
      seen++;
      off += worst * worst;
      for (let c = 0; c < 3; c++) {
        const [s, value] = [sums[c], data[i + c]];
        s[0]++;
        s[1] += u;
        s[2] += v;
        s[3] += u * u;
        s[4] += u * v;
        s[5] += v * v;
        s[6] += value;
        s[7] += u * value;
        s[8] += v * value;
      }
    }
    if (seen < 20) break;
    noise = Math.sqrt(off / seen);
    planes = sums.map((s) => planeOf(s));
  }

  const unlike = new Float32Array(width * height);
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p++) {
      const [u, v] = [x / width - 0.5, y / height - 0.5];
      let far = 0;
      for (let c = 0; c < 3; c++) {
        const [a, b, d] = planes[c];
        far = Math.max(far, Math.abs(data[p * 4 + c] - a - b * u - d * v));
      }
      unlike[p] = far;
    }
  }
  return { unlike, least: Math.max(LEAST_LEVELS, noise * 3.5) };
}

/** Least squares of a plane, from its sums: 1, u, v, uu, uv, vv, z, uz, vz. */
function planeOf(s: Float64Array): number[] {
  const [n, u, v, uu, uv, vv, z, uz, vz] = s;
  const det =
    n * (uu * vv - uv * uv) - u * (u * vv - uv * v) + v * (u * uv - uu * v);
  if (Math.abs(det) < 1e-9 * n * n * n) return [z / n, 0, 0];
  return [
    (z * (uu * vv - uv * uv) -
      u * (uz * vv - uv * vz) +
      v * (uz * uv - uu * vz)) /
      det,
    (n * (uz * vv - uv * vz) - z * (u * vv - uv * v) + v * (u * vz - uz * v)) /
      det,
    (n * (uu * vz - uz * uv) - u * (u * vz - uz * v) + z * (u * uv - uu * v)) /
      det,
  ];
}

/** Whether any (or all) of the pixels within `reach` each way are set: what widens a mask, or narrows it. */
function spread(
  mask: Uint8Array,
  width: number,
  height: number,
  reach: number,
  want: 0 | 1,
): Uint8Array {
  const pass = (
    from: Uint8Array,
    lines: number,
    length: number,
    next: number,
    line: number,
  ) => {
    const to = new Uint8Array(from.length);
    for (let l = 0; l < lines; l++) {
      // How far back the last one looked for is, seen from both ends.
      let last = -Infinity;
      for (let i = 0, p = l * line; i < length; i++, p += next) {
        if (from[p] === want) last = i;
        to[p] = i - last <= reach ? want : 1 - want;
      }
      last = Infinity;
      for (
        let i = length - 1, p = l * line + i * next;
        i >= 0;
        i--, p -= next
      ) {
        if (from[p] === want) last = i;
        if (last - i <= reach) to[p] = want;
      }
    }
    return to;
  };
  const across = pass(mask, height, width, 1, width);
  return pass(across, width, height, width, 1);
}

const wider = (m: Uint8Array, w: number, h: number, r: number) =>
  r > 0 ? spread(m, w, h, r, 1) : m;
const narrower = (m: Uint8Array, w: number, h: number, r: number) =>
  r > 0 ? spread(m, w, h, r, 0) : m;

/** The pixels of each thing in a mask that hangs together (`want` 1), each list once. */
function pieces(
  mask: Uint8Array,
  width: number,
  height: number,
  want: 0 | 1,
): Int32Array[] {
  const seen = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  const all: Int32Array[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (seen[start] || mask[start] !== want) continue;
    let [read, end] = [0, 0];
    const put = (p: number) => {
      if (seen[p] || mask[p] !== want) return;
      seen[p] = 1;
      queue[end++] = p;
    };
    put(start);
    while (read < end) {
      const p = queue[read++];
      const x = p % width;
      if (x > 0) put(p - 1);
      if (x < width - 1) put(p + 1);
      if (p >= width) put(p - width);
      if (p < width * (height - 1)) put(p + width);
    }
    all.push(queue.slice(0, end));
  }
  return all;
}

/** What the lid is seen all round of is a hole in a photo, and the photo's. */
function filled(mask: Uint8Array, width: number, height: number) {
  const full = mask.slice();
  for (const piece of pieces(mask, width, height, 0)) {
    const atEdge = piece.some((p) => {
      const x = p % width;
      return (
        x === 0 || x === width - 1 || p < width || p >= width * (height - 1)
      );
    });
    if (!atEdge) for (const p of piece) full[p] = 1;
  }
  return full;
}

/** The corners of what is drawn tight round a thing: the ends of its rows are enough to tell. */
function hullOf(piece: Int32Array, width: number): XY[] {
  const rows = new Map<number, [number, number]>();
  for (const p of piece) {
    const [x, y] = [p % width, Math.floor(p / width)];
    const row = rows.get(y);
    if (!row) rows.set(y, [x, x]);
    else if (x < row[0]) row[0] = x;
    else if (x > row[1]) row[1] = x;
  }
  const points = [...rows]
    .flatMap(([y, [from, to]]) => [
      { x: from, y },
      { x: to + 1, y },
      { x: from, y: y + 1 },
      { x: to + 1, y: y + 1 },
    ])
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (all: XY[]) => {
    const kept: XY[] = [];
    for (const point of all) {
      while (kept.length > 1) {
        const [a, b] = kept.slice(-2);
        const turn =
          (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
        if (turn > 0) break;
        kept.pop();
      }
      kept.push(point);
    }
    kept.pop();
    return kept;
  };
  return [...half(points), ...half(points.reverse())];
}

/** The same rectangle, said as one turned by no more than 45°. */
function upright(box: ScannedPhoto): ScannedPhoto {
  let { width, height, angle } = box;
  while (angle > 45) {
    angle -= 90;
    [width, height] = [height, width];
  }
  while (angle <= -45) {
    angle += 90;
    [width, height] = [height, width];
  }
  return { ...box, width, height, angle };
}

/** The smallest rectangle round points, whichever way it is turned: one of its sides lies on a side of their outline. */
function smallestBox(hull: readonly XY[]): ScannedPhoto {
  let best: ScannedPhoto | null = null;
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) return;
    const [cos, sin] = [(b.x - a.x) / length, (b.y - a.y) / length];
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const { x, y } of hull) {
      const [u, v] = [x * cos + y * sin, y * cos - x * sin];
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const [width, height] = [u1 - u0, v1 - v0];
    if (best && best.width * best.height <= width * height) return;
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    best = {
      x: u * cos - v * sin,
      y: u * sin + v * cos,
      width,
      height,
      angle: Math.atan2(sin, cos) / RADIANS,
    };
  });
  return upright(best ?? { x: 0, y: 0, width: 0, height: 0, angle: 0 });
}

/** A side's edge as it was followed: how far out it is at its middle, how much that changes along it, and by how many places. */
type Side = { out: number; slope: number; seen: number };

/** The straight line most of the places lie on; null when too few do. */
function lineOn(
  places: readonly [number, number][],
  near: number,
): Side | null {
  const { length } = places;
  if (length < 8) return null;
  const on = (slope: number, out: number) =>
    places.filter(([along, at]) => Math.abs(at - out - slope * along) <= near);
  let best: readonly [number, number][] = [];
  // Two places some way apart say a line; enough pairs of them, always the same.
  const apart = [0.35, 0.5, 0.65, 0.8].map((s) => Math.floor(length * s));
  for (const gap of apart) {
    const step = Math.max(1, Math.floor((length - gap) / 24));
    for (let i = 0; i + gap < length; i += step) {
      const [[a, from], [b, to]] = [places[i], places[i + gap]];
      if (b === a) continue;
      const slope = (to - from) / (b - a);
      const lies = on(slope, from - slope * a);
      if (lies.length > best.length) best = lies;
    }
  }
  if (best.length < Math.max(8, length * 0.2)) return null;
  const count = best.length;
  const along = best.reduce((sum, [a]) => sum + a, 0) / count;
  const at = best.reduce((sum, [, o]) => sum + o, 0) / count;
  let [cross, square] = [0, 0];
  for (const [a, o] of best) {
    cross += (a - along) * (o - at);
    square += (a - along) ** 2;
  }
  const slope = square ? cross / square : 0;
  return { slope, out: at - slope * along, seen: count };
}

/** The box with its sides laid on the photo's own edges. */
function onEdges(
  box: ScannedPhoto,
  unlike: Float32Array,
  least: number,
  width: number,
  height: number,
): ScannedPhoto {
  let now = box;
  for (let round = 0; round < 3; round++) {
    const [cos, sin] = [
      Math.cos(now.angle * RADIANS),
      Math.sin(now.angle * RADIANS),
    ];
    const read = (x: number, y: number) => {
      const [fx, fy] = [x - 0.5, y - 0.5];
      const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
      if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) return 0;
      const [u, v] = [fx - x0, fy - y0];
      const p = y0 * width + x0;
      return (
        (unlike[p] * (1 - u) + unlike[p + 1] * u) * (1 - v) +
        (unlike[p + width] * (1 - u) + unlike[p + width + 1] * u) * v
      );
    };
    const reach = [0.06, 0.02, 0.01][round] * Math.max(now.width, now.height);
    const sides = [0, 1, 2, 3].map((turn) => {
      // Out through the top, the right, the bottom, the left.
      const [outX, outY] = [
        [sin, -cos],
        [cos, sin],
        [-sin, cos],
        [-cos, -sin],
      ][turn];
      const [alongX, alongY] = [-outY, outX];
      const [far, long] =
        turn % 2 ? [now.width / 2, now.height] : [now.height / 2, now.width];
      const room = Math.max(4, reach);
      const places: [number, number][] = [];
      const count = Math.min(400, Math.max(12, Math.round(long * 0.9)));
      for (let i = 0; i < count; i++) {
        const along = ((i + 0.5) / count - 0.5) * long * 0.92;
        const levelAt = (out: number) =>
          read(
            now.x + alongX * along + outX * (far + out),
            now.y + alongY * along + outY * (far + out),
          );
        // In from outside, to where the lid ends: where two looks in a row aren't it.
        for (let out = room; out >= -room; out -= 0.5) {
          if (levelAt(out) < least || levelAt(out - 1) < least) continue;
          // The edge is half way to what the photo is just inside it.
          const inside = Math.max(levelAt(out - 1.5), levelAt(out - 2.5));
          const half = Math.max(least, inside / 2);
          let at = out;
          while (at > out - 2.5 && levelAt(at) < half) at -= 0.125;
          places.push([along, at]);
          break;
        }
      }
      return lineOn(places, 0.8);
    });
    // Each side says how far it is turned; the longest that agree have it.
    const turned = sides.flatMap((side, turn) =>
      side
        ? [
            {
              slope: side.slope,
              weight: side.seen * (turn % 2 ? now.height : now.width) ** 2,
            },
          ]
        : [],
    );
    if (!turned.length) return now;
    const weightNear = (slope: number) =>
      turned.reduce(
        (sum, each) =>
          Math.abs(each.slope - slope) < 0.012 ? sum + each.weight : sum,
        0,
      );
    const lead = turned.reduce((a, b) =>
      weightNear(b.slope) > weightNear(a.slope) ? b : a,
    );
    const agreed = turned.filter(
      ({ slope }) => Math.abs(slope - lead.slope) < 0.012,
    );
    const slope =
      agreed.reduce((sum, each) => sum + each.slope * each.weight, 0) /
      agreed.reduce((sum, each) => sum + each.weight, 0);
    // A side that goes its own way isn't the photo's: it stays where it was.
    const [top, right, bottom, left] = sides.map((side) =>
      side && Math.abs(side.slope - slope) < 0.03 ? side.out : 0,
    );
    const [across, down] = [(right - left) / 2, (bottom - top) / 2];
    now = {
      x: now.x + across * cos - down * sin,
      y: now.y + across * sin + down * cos,
      width: now.width + left + right,
      height: now.height + top + bottom,
      // Out grows as one goes round clockwise: the side leans back.
      angle: now.angle - Math.atan(slope) / RADIANS,
    };
  }
  return upright(now);
}

/** How much a picture changes across a straight line, in levels, along most of it: seven places in ten change as much. */
function stepAcross(
  { width, height, data }: Scan,
  [from, to]: readonly [XY, XY],
  off: number,
): number {
  const long = Math.hypot(to.x - from.x, to.y - from.y);
  if (!long) return 0;
  const [ux, uy] = [(to.x - from.x) / long, (to.y - from.y) / long];
  const steps: number[] = [];
  for (let t = long * 0.05; t < long * 0.95; t += 1) {
    const look = (away: number) => {
      const x = Math.floor(from.x + ux * t - uy * (off + away));
      const y = Math.floor(from.y + uy * t + ux * (off + away));
      return x < 0 || y < 0 || x >= width || y >= height
        ? -1
        : (y * width + x) * 4;
    };
    const [a, b] = [look(-1.5), look(1.5)];
    if (a < 0 || b < 0) continue;
    let far = 0;
    for (let c = 0; c < 3; c++) {
      far = Math.max(far, Math.abs(data[a + c] - data[b + c]));
    }
    steps.push(far);
  }
  steps.sort((a, b) => a - b);
  return steps[Math.floor(steps.length * 0.3)] ?? 0;
}

/**
 * The two things photos that touch are, cut along the edge between them:
 * from where their outline turns in, the way that leaves two full
 * rectangles and that the picture itself changes across. Null when they are
 * one, as a photo is whose corner is as pale as the lid.
 */
function cutApart(
  piece: Int32Array,
  scan: Scan,
  box: ScannedPhoto,
): [Int32Array, Int32Array] | null {
  const { width } = scan;
  const isIn = new Uint8Array(scan.width * scan.height);
  for (const p of piece) isIn[p] = 1;
  const xy = (p: number): XY => ({
    x: (p % width) + 0.5,
    y: Math.floor(p / width) + 0.5,
  });
  const rim: XY[] = [];
  for (const p of piece) {
    const x = p % width;
    const inside =
      x > 0 &&
      x < width - 1 &&
      isIn[p - 1] &&
      isIn[p + 1] &&
      isIn[p - width] &&
      isIn[p + width];
    if (!inside) rim.push(xy(p));
  }
  // Where it turns in the most, from each side of what is drawn round it.
  const hull = hullOf(piece, width);
  const short = Math.min(box.width, box.height);
  const turns: XY[] = [];
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    if (long < short * 0.1) return;
    let [deepest, depth]: [XY | null, number] = [null, short * 0.03];
    for (const at of rim) {
      const along =
        ((at.x - a.x) * (b.x - a.x) + (at.y - a.y) * (b.y - a.y)) / long;
      if (along < 0 || along > long) continue;
      const away =
        Math.abs((at.x - a.x) * (b.y - a.y) - (at.y - a.y) * (b.x - a.x)) /
        long;
      // Seen from that side: nothing of it lies between.
      if (away <= depth) continue;
      const clear = [0.15, 0.4, 0.7, 0.95].every((share) => {
        const foot = {
          x: a.x + ((b.x - a.x) * along) / long,
          y: a.y + ((b.y - a.y) * along) / long,
        };
        const x = Math.floor(foot.x + (at.x - foot.x) * share);
        const y = Math.floor(foot.y + (at.y - foot.y) * share);
        return !isIn[y * width + x];
      });
      if (clear) [deepest, depth] = [at, away];
    }
    if (deepest) turns.push(deepest);
  });

  const few = piece.filter((_, i) => i % Math.ceil(piece.length / 4000) === 0);
  const each = piece.length / few.length;
  const sides = (at: XY, degrees: number, all: Int32Array) => {
    const [cos, sin] = [
      Math.cos(degrees * RADIANS),
      Math.sin(degrees * RADIANS),
    ];
    const isOver = (p: number) => {
      const { x, y } = xy(p);
      return (y - at.y) * cos - (x - at.x) * sin > 0;
    };
    return [all.filter(isOver), all.filter((p) => !isOver(p))] as const;
  };
  const fullness = (at: XY, degrees: number) => {
    const two = sides(at, degrees, few);
    if (two.some((part) => part.length * each < piece.length * 0.06)) return 0;
    return (
      piece.length /
      two.reduce(
        (sum, part) => sum + areaOf(smallestBox(hullOf(part, width))),
        0,
      )
    );
  };
  /** The part of a line that lies in the piece. */
  const within = (at: XY, degrees: number): [XY, XY] | null => {
    const [cos, sin] = [
      Math.cos(degrees * RADIANS),
      Math.sin(degrees * RADIANS),
    ];
    const reach = box.width + box.height;
    let [from, to]: (XY | null)[] = [null, null];
    for (let t = -reach; t <= reach; t += 1) {
      const point = { x: at.x + cos * t, y: at.y + sin * t };
      const [x, y] = [Math.floor(point.x), Math.floor(point.y)];
      if (x < 0 || y < 0 || x >= width || y >= scan.height) continue;
      if (!isIn[y * width + x]) continue;
      from ??= point;
      to = point;
    }
    return from && to ? [from, to] : null;
  };
  const alone = piece.length / areaOf(box);
  let best: { at: XY; degrees: number; change: number } | null = null;
  for (const at of turns) {
    for (let degrees = 0; degrees < 180; degrees += 1) {
      const full = fullness(at, degrees);
      if (full < 0.9 || full < alone + 0.06) continue;
      const line = within(at, degrees);
      if (!line) continue;
      const on = Math.max(
        ...[-2, -1, 0, 1, 2].map((off) => stepAcross(scan, line, off)),
      );
      const beside =
        [-18, -12, -8, 8, 12, 18].reduce(
          (sum, off) => sum + stepAcross(scan, line, off),
          0,
        ) / 6;
      if (on < 8 || on < beside * 1.6) continue;
      const change = (on - beside) * full;
      if (!best || change > best.change) best = { at, degrees, change };
    }
  }
  if (!best) return null;
  const [one, other] = sides(best.at, best.degrees, piece);
  return [one, other];
}

const areaOf = ({ width, height }: ScannedPhoto) => width * height;

/** Whether a point is on a box, `room` of each side left out. */
function isOn(box: ScannedPhoto, { x, y }: XY, room = 0): boolean {
  const [cos, sin] = [
    Math.cos(box.angle * RADIANS),
    Math.sin(box.angle * RADIANS),
  ];
  const [dx, dy] = [x - box.x, y - box.y];
  return (
    Math.abs(dx * cos + dy * sin) <= box.width * (0.5 - room) &&
    Math.abs(dy * cos - dx * sin) <= box.height * (0.5 - room)
  );
}

/** A box's corners: top left, top right, bottom right, bottom left. */
export function scannedCorners(box: ScannedPhoto): [XY, XY, XY, XY] {
  const [cos, sin] = [
    Math.cos(box.angle * RADIANS),
    Math.sin(box.angle * RADIANS),
  ];
  const corner = (u: number, v: number): XY => ({
    x: box.x + u * box.width * cos - v * box.height * sin,
    y: box.y + u * box.width * sin + v * box.height * cos,
  });
  return [
    corner(-0.5, -0.5),
    corner(0.5, -0.5),
    corner(0.5, 0.5),
    corner(-0.5, 0.5),
  ];
}

/** Top to bottom in rows, left to right in each. */
function inRows(boxes: readonly ScannedPhoto[]): ScannedPhoto[] {
  const left = [...boxes].sort((a, b) => a.y - b.y);
  const rows: ScannedPhoto[] = [];
  while (left.length) {
    const [first] = left;
    const row = left.filter(({ y }) => y < first.y + first.height / 2);
    for (const box of row) left.splice(left.indexOf(box), 1);
    rows.push(...row.sort((a, b) => a.x - b.x));
  }
  return rows;
}

/** The photos on a scan, in the order they are read; none when nothing lies there. */
export function photosOnScan(scan: Scan): ScannedPhoto[] {
  const { width, height } = scan;
  if (width < 16 || height < 16) return [];
  const long = Math.max(width, height);
  const { unlike, least } = unlikeLid(scan);
  const mask = new Uint8Array(width * height);
  for (let p = 0; p < mask.length; p++) mask[p] = unlike[p] >= least ? 1 : 0;
  // Gaps in a pale edge close; then dust, hairs and the lid's rim go.
  const gap = Math.max(1, Math.round(long * 0.002));
  const dust = Math.max(1, Math.round(long * 0.004));
  const whole = filled(
    narrower(wider(mask, width, height, gap), width, height, gap),
    width,
    height,
  );
  const clean = wider(
    narrower(whole, width, height, dust),
    width,
    height,
    dust,
  );

  const isPhoto = (box: ScannedPhoto) =>
    areaOf(box) >= width * height * LEAST_AREA &&
    Math.min(box.width, box.height) >= long * LEAST_SIDE;

  const boxesOf = (piece: Int32Array, deep = 0): ScannedPhoto[] => {
    const box = smallestBox(hullOf(piece, width));
    if (!isPhoto(box)) return [];
    if (piece.length < areaOf(box) * FULL && deep < 6) {
      const parts = cutApart(piece, scan, box);
      if (parts) return parts.flatMap((part) => boxesOf(part, deep + 1));
    }
    return [onEdges(box, unlike, least, width, height)];
  };

  const found = pieces(clean, width, height, 1)
    .filter((piece) => piece.length >= width * height * LEAST_AREA * 0.5)
    .flatMap((piece) => boxesOf(piece))
    .filter(isPhoto)
    .sort((a, b) => areaOf(b) - areaOf(a));
  // A pale photo may come in pieces: one that lies on another is a part of it.
  const kept: ScannedPhoto[] = [];
  for (const box of found) {
    const inside = kept.some((large) => isOn(large, box, 0.05));
    if (!inside) kept.push(box);
  }
  return inRows(kept);
}
