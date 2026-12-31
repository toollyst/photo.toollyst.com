// What a retoucher looks for zoomed in, by numbers: where the picture as it
// comes out has an edge whose color is not between its two sides (a halo:
// the old sky along a roof, a sharpening rim, a fringe round a cut-out),
// where it has lost the photo's own texture with its color kept (skin or a
// wall smoothed flat), and where a change stops softly in the middle of a
// part the photo had even (a seam: a new sky that ends short of the
// horizon, a grade fading out across a wall). All read against the photo
// before its layers, so what the photo had is not counted. Pure functions
// over RGBA bytes.

import { oklabOf, type Pixels, type Rect } from '@photo/engine';

/** A part of the picture with a problem, 0–1, and how bad. */
export type QualityRegion = { area: Rect; amount: number };

export type Quality = {
  halo: QualityRegion[];
  flattened: QualityRegion[];
  seam: QualityRegion[];
  /** The smaller regions of each past the largest few, counted, never dropped unsaid. */
  more: { halo: number; flattened: number; seam: number };
};

/** Nothing found: a picture not judged, or a blank canvas. */
export const NO_QUALITY: Quality = {
  halo: [],
  flattened: [],
  seam: [],
  more: { halo: 0, flattened: 0, seam: 0 },
};

/** The side of a block the picture is judged in, in pixels. */
export const BLOCK = 32;
/** How far either side of an edge its two sides are read, in pixels. */
const SIDES = [2, 5];
/** The least step in lightness (Oklab L) a pixel to the next that is an edge. */
const EDGE = 0.04;
/** How far (Oklab) off the line between its sides an edge's color is a halo. */
const OFF = 0.05;
/**
 * And the least share of the step between its sides it is off by: a crisp
 * edge's slight overshoot (a light sharpen) is not a halo.
 */
const STEP_SHARE = 0.25;
/** How far along an edge, either way, its colors are read together, in pixels. */
const ALONG = 5;
/** How many times what noise alone would make it a color has to be off to count. */
const SURE = 6;
/** The cosine of how far an edge may turn and still be the one the photo had. */
const SAME_WAY = 0.85;
/** Halo pixels a block needs, and their least share of its edge pixels. */
const HALO_PIXELS = 16;
const HALO_SHARE = 0.08;
/** The photo's texture (mean |Laplacian| of L) below which there is none to lose. */
const TEXTURE = 0.012;
/** The least share of it left before a block counts as flattened. */
const KEPT = 0.4;
/** Mean lightness and color changes past which a block is new, not flattened. */
const NEW_LIGHT = 0.1;
const NEW_COLOR = 0.05;
/**
 * How far either side of a seam it is read, of the shorter side (a seam can
 * be a few pixels wide or a fifth of the picture), and at least in pixels.
 */
const SEAM_REACHES = [0.02, 0.06, 0.12];
const SEAM_LEAST = 8;
/** How even (Oklab) the photo is across a seam. */
const EVEN = 0.03;
/** How differently (Oklab) a seam's two sides changed at least, and in color (a, b) alone: a shadow only darkens. */
const SEAM_CHANGE = 0.12;
const SEAM_COLOR = 0.06;
/** Seam pixels a block needs: more than a crisp edge's line of them. */
const SEAM_PIXELS = 64;
/** The most regions said of each; the rest are counted. */
const MOST = 3;

/** 0 below a quarter under `threshold`, 1 past a quarter over it, straight between. */
const soft = (value: number, threshold: number) =>
  Math.min(1, Math.max(0, (value - threshold * 0.75) / (threshold * 0.5)));

const LINEAR = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** Oklab per pixel (3 numbers), and which pixels are mostly opaque. */
function labOf({ width, height, data }: Pixels) {
  const lab = new Float32Array(width * height * 3);
  const seen = new Uint8Array(width * height);
  const out = [0, 0, 0];
  for (let p = 0; p < width * height; p++) {
    if (data[p * 4 + 3] < 128) continue;
    seen[p] = 1;
    oklabOf(
      LINEAR[data[p * 4]],
      LINEAR[data[p * 4 + 1]],
      LINEAR[data[p * 4 + 2]],
      out,
    );
    lab[p * 3] = out[0];
    lab[p * 3 + 1] = out[1];
    lab[p * 3 + 2] = out[2];
  }
  return { lab, seen };
}

type Lab = ReturnType<typeof labOf>;

/** Lightness's gradient at a pixel (per pixel), by Sobel. */
function gradientAt(lab: Float32Array, width: number, x: number, y: number) {
  const L = (dx: number, dy: number) => lab[((y + dy) * width + x + dx) * 3];
  const gx =
    (L(1, -1) + 2 * L(1, 0) + L(1, 1) - L(-1, -1) - 2 * L(-1, 0) - L(-1, 1)) /
    8;
  const gy =
    (L(-1, 1) + 2 * L(0, 1) + L(1, 1) - L(-1, -1) - 2 * L(0, -1) - L(1, -1)) /
    8;
  return [gx, gy];
}

/** Where the color at `p` lies between those at `a` and `b`: how far along (0–1), how far off the line between them, and how long that is. */
function between({ lab }: Lab, p: number, a: number, b: number) {
  let along = 0;
  let span = 0;
  for (let c = 0; c < 3; c++) {
    const ab = lab[b * 3 + c] - lab[a * 3 + c];
    along += (lab[p * 3 + c] - lab[a * 3 + c]) * ab;
    span += ab * ab;
  }
  const t = span > 1e-9 ? Math.max(0, Math.min(1, along / span)) : 0;
  let off = 0;
  for (let c = 0; c < 3; c++) {
    const on =
      lab[a * 3 + c] + t * (lab[b * 3 + c] - lab[a * 3 + c]) - lab[p * 3 + c];
    off += on * on;
  }
  return { t, off: Math.sqrt(off), span: Math.sqrt(span) };
}

/** The pixels `reach` either side of (x, y) along (nx, ny); null when one isn't there to be seen. */
function sidesOf(
  { seen }: Lab,
  width: number,
  height: number,
  x: number,
  y: number,
  nx: number,
  ny: number,
  reach: number,
): [number, number] | null {
  const ax = Math.round(x - nx * reach);
  const ay = Math.round(y - ny * reach);
  const bx = Math.round(x + nx * reach);
  const by = Math.round(y + ny * reach);
  if (ax < 0 || ay < 0 || bx < 0 || by < 0) return null;
  if (ax >= width || bx >= width || ay >= height || by >= height) return null;
  const a = ay * width + ax;
  const b = by * width + bx;
  return seen[a] && seen[b] ? [a, b] : null;
}

/** The gradient of the lightness of a picture at each of its pixels, but its outermost. */
function gradientsOf(lab: Float32Array, width: number, height: number) {
  const across = new Float32Array(width * height);
  const down = new Float32Array(width * height);
  // As `gradientAt` has it, the sums its neighbors share taken once.
  const light = new Float32Array(width * height);
  for (let p = 0; p < light.length; p++) light[p] = lab[p * 3];
  for (let y = 1; y < height - 1; y++) {
    for (let p = y * width + 1; p < (y + 1) * width - 1; p++) {
      const falling = light[p + 1 + width] - light[p - 1 - width];
      const rising = light[p + 1 - width] - light[p - 1 + width];
      across[p] = (falling + rising + 2 * (light[p + 1] - light[p - 1])) / 8;
      down[p] =
        (falling - rising + 2 * (light[p + width] - light[p - width])) / 8;
    }
  }
  return { across, down };
}

type Gradients = ReturnType<typeof gradientsOf>;

/** The mean gradient round a pixel: which way an edge there faces, where noise alone faces every way. */
function facingAt(
  { across, down }: Gradients,
  width: number,
  height: number,
  x: number,
  y: number,
): [number, number] {
  let gx = 0;
  let gy = 0;
  let n = 0;
  for (let j = Math.max(1, y - 2); j <= Math.min(height - 2, y + 2); j++) {
    for (let i = Math.max(1, x - 2); i <= Math.min(width - 2, x + 2); i++) {
      gx += across[j * width + i];
      gy += down[j * width + i];
      n++;
    }
  }
  return [gx / n, gy / n];
}

/**
 * How far (Oklab) the colors along the edge through (x, y), which faces
 * (nx, ny), are off the line between the colors `reach` pixels either side
 * of it: the most of `SIDES` that is off by `STEP_SHARE` of that step. A
 * halo runs along its edge; what noise puts off the line here it doesn't a
 * pixel on, so off is what they are together, and only when it is past what
 * the photo `had` there by `SURE` times what their scatter alone makes it.
 */
function offLine(
  lab: Lab,
  width: number,
  height: number,
  x: number,
  y: number,
  nx: number,
  ny: number,
  had = 0,
): number {
  let most = 0;
  for (const reach of SIDES) {
    const sum = [0, 0, 0];
    let squares = 0;
    let step = 0;
    let n = 0;
    for (let k = -ALONG; k <= ALONG; k++) {
      const px = Math.round(x - ny * k);
      const py = Math.round(y + nx * k);
      const sides = sidesOf(lab, width, height, px, py, nx, ny, reach);
      if (!sides) continue;
      const p = py * width + px;
      const { t, span } = between(lab, p, ...sides);
      const [a, b] = sides;
      for (let c = 0; c < 3; c++) {
        const from = lab.lab[a * 3 + c];
        const by = lab.lab[p * 3 + c] - from - t * (lab.lab[b * 3 + c] - from);
        sum[c] += by;
        squares += by * by;
      }
      step += span;
      n++;
    }
    if (n <= ALONG) continue;
    const off = Math.hypot(...sum) / n;
    if (off * n < STEP_SHARE * step) continue;
    const scatter = Math.max(0, squares / n - off * off) / (n - 1);
    if (off - had >= SURE * Math.sqrt(scatter)) most = Math.max(most, off);
  }
  return most;
}

const distance = (lab: Float32Array, p: number, other: Float32Array, q = p) =>
  Math.hypot(
    lab[p * 3] - other[q * 3],
    lab[p * 3 + 1] - other[q * 3 + 1],
    lab[p * 3 + 2] - other[q * 3 + 2],
  );

/**
 * How differently the two sides of a soft seam through `p` across (dx, dy)
 * changed, or 0 when there is none: the photo even from `a` to `b`, the
 * sides changed differently, in color too (a new sky beside the old one,
 * tinted or not), and `p` part way between. Read as a halo is, along the
 * seam (`along`, a pixel on by it): where noise or a pattern makes it look
 * so at one place, it doesn't at the next.
 */
function seamAt(
  now: Lab,
  was: Lab,
  p: number,
  a: number,
  b: number,
  along: number,
): number {
  if (!isSeam(now, was, p, a, b)) return 0;
  const sum = [0, 0, 0];
  const mid = [0, 0, 0];
  let squares = 0;
  let n = 0;
  for (let k = -ALONG; k <= ALONG; k++) {
    const by = k * along;
    const [q, qa, qb] = [p + by, a + by, b + by];
    if (qa < 0 || qb * 3 >= now.lab.length) continue;
    if (!now.seen[qa] || !now.seen[qb] || !was.seen[qa] || !was.seen[qb]) {
      continue;
    }
    for (let c = 0; c < 3; c++) {
      const da = now.lab[qa * 3 + c] - was.lab[qa * 3 + c];
      const differs = now.lab[qb * 3 + c] - was.lab[qb * 3 + c] - da;
      sum[c] += differs;
      squares += differs * differs;
      mid[c] += now.lab[q * 3 + c] - was.lab[q * 3 + c] - da;
    }
    n++;
  }
  if (n <= ALONG) return 0;
  const apart = sum.reduce((all, each) => all + (each / n) ** 2, 0);
  const color = (sum[1] / n) ** 2 + (sum[2] / n) ** 2;
  if (apart < SEAM_CHANGE * SEAM_CHANGE || color < SEAM_COLOR * SEAM_COLOR) {
    return 0;
  }
  const scatter = Math.max(0, squares / n - apart) / (n - 1);
  if (apart < SURE * SURE * scatter) return 0;
  // Some of each side there, not a third color.
  const t =
    sum.reduce((all, each, c) => all + each * mid[c], 0) / apart / n / n;
  if (t <= 0.2 || t >= 0.8) return 0;
  const off = Math.hypot(...mid.map((each, c) => (each - t * sum[c]) / n));
  return off < STEP_SHARE * Math.sqrt(apart) ? Math.sqrt(apart) : 0;
}

/** Whether one place looks as if a soft seam went through it. */
function isSeam(now: Lab, was: Lab, p: number, a: number, b: number): boolean {
  if (!now.seen[a] || !now.seen[b] || !was.seen[a] || !was.seen[b]) {
    return false;
  }
  if (distance(was.lab, a, was.lab, b) > EVEN) return false;
  if (distance(was.lab, p, was.lab, a) > EVEN) return false;
  // Each side's change, and how it differs from one side to the other.
  let apart = 0;
  let color = 0;
  let along = 0;
  for (let c = 0; c < 3; c++) {
    const da = now.lab[a * 3 + c] - was.lab[a * 3 + c];
    const differs = now.lab[b * 3 + c] - was.lab[b * 3 + c] - da;
    apart += differs * differs;
    if (c) color += differs * differs;
    along += (now.lab[p * 3 + c] - was.lab[p * 3 + c] - da) * differs;
  }
  if (apart < SEAM_CHANGE * SEAM_CHANGE || color < SEAM_COLOR * SEAM_COLOR) {
    return false;
  }
  const t = along / apart;
  return t > 0.2 && t < 0.8;
}

/** Flagged blocks joined where they touch, every one, the biggest first, as parts of the picture. */
export function regionsOf(
  flagged: Float32Array,
  columns: number,
  rows: number,
  width: number,
  height: number,
  least: number,
): QualityRegion[] {
  const seen = new Uint8Array(columns * rows);
  const found: (QualityRegion & { blocks: number })[] = [];
  for (let start = 0; start < columns * rows; start++) {
    if (!flagged[start] || seen[start]) continue;
    const queue = [start];
    seen[start] = 1;
    let [x0, y0, x1, y1] = [columns, rows, 0, 0];
    let total = 0;
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i];
      const cx = at % columns;
      const cy = (at - cx) / columns;
      total += flagged[at];
      x0 = Math.min(x0, cx);
      y0 = Math.min(y0, cy);
      x1 = Math.max(x1, cx + 1);
      y1 = Math.max(y1, cy + 1);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue;
        const next = ny * columns + nx;
        if (flagged[next] && !seen[next]) {
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    if (queue.length < least) continue;
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const left = (x0 * BLOCK) / width;
    const top = (y0 * BLOCK) / height;
    found.push({
      area: {
        x: round(left),
        y: round(top),
        width: round(Math.min(1, (x1 * BLOCK) / width) - left),
        height: round(Math.min(1, (y1 * BLOCK) / height) - top),
      },
      amount: total / queue.length,
      blocks: queue.length,
    });
  }
  return found
    .sort((a, b) => b.blocks - a.blocks)
    .map(({ area, amount }) => ({ area, amount: Math.round(amount) }));
}

/**
 * Whether the picture is one color wherever it shows: a blank canvas, with
 * no photo in it whose edges, evenness and texture a design could spoil.
 */
export function blankCanvas({ data }: Pixels): boolean {
  let first = -1;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    if (first < 0) first = i;
    else if (
      data[i] !== data[first] ||
      data[i + 1] !== data[first + 1] ||
      data[i + 2] !== data[first + 2]
    ) {
      return false;
    }
  }
  return true;
}

/** How a thing went from where it was: by so much of the shorter side, larger and turned about its middle. */
export type Way = {
  byX: number;
  byY: number;
  scaleX: number;
  scaleY: number;
  turn: number;
};

/** What was moved or copied here: the photo it came from, for each pixel the one there it is (-1 where none is), and which of the ways it went. */
export type Lifted = {
  photo: Pixels;
  from: Int32Array;
  ways: readonly Way[];
  by: Uint16Array;
};

/** Which way an edge that faced (x, y) faces once it went a `way`, of length 1. */
function facing({ scaleX, scaleY, turn }: Way, x: number, y: number) {
  const angle = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [u, v] = [(x * 100) / scaleX, (y * 100) / scaleY];
  const long = Math.hypot(u, v) || 1;
  return [(cos * u - sin * v) / long, (sin * u + cos * v) / long];
}

/** How much nearer to what was behind a thing than to it a pixel was to be of that. */
const BEHIND = 0.5;

/**
 * What a thing brought along of what was behind it, at pixel `p` of `now`:
 * how strong its edge was there where it came from, and how far (Oklab)
 * its color is off the line from the thing to where it is now, when it was
 * of the other side there. Its own rim, however it stands out, is its own.
 */
function broughtAlong(
  now: Lab,
  source: Lab,
  { from, ways, by }: Lifted,
  p: number,
  width: number,
  height: number,
): { edge: number; off: number } {
  // A pixel off at most, it is the one there most like it.
  const fx = from[p] % width;
  const fy = (from[p] - fx) / width;
  let nearest = Number.POSITIVE_INFINITY;
  let [sx, sy, edge] = [fx, fy, 0];
  let [gx, gy] = [0, 0];
  for (let y = Math.max(1, fy - 1); y <= Math.min(height - 2, fy + 1); y++) {
    for (let x = Math.max(1, fx - 1); x <= Math.min(width - 2, fx + 1); x++) {
      const across = gradientAt(source.lab, width, x, y);
      const strength = Math.hypot(...across);
      if (strength > edge) [edge, gx, gy] = [strength, ...across];
      const apart = distance(now.lab, p, source.lab, y * width + x);
      if (apart < nearest) [nearest, sx, sy] = [apart, x, y];
    }
  }
  if (!edge) return { edge, off: 0 };
  const [mx, my] = [gx / edge, gy / edge];
  const [nx, ny] = facing(ways[by[p]], mx, my);
  const x = p % width;
  const y = (p - x) / width;
  let most = 0;
  for (const reach of SIDES) {
    const sides = sidesOf(now, width, height, x, y, nx, ny, reach);
    const were = sidesOf(source, width, height, sx, sy, mx, my, reach);
    if (!sides || !were) continue;
    const [a, b] = sides.map((side) => from[side] >= 0);
    // At the border of what was moved: the thing on one side, not on the other.
    if (a === b) continue;
    // Of what was behind it there, and neither its own nor what is here now.
    const had = between(source, sy * width + sx, ...were);
    if (had.off > OFF || (a ? had.t : 1 - had.t) < BEHIND) continue;
    if (distance(now.lab, sides[a ? 1 : 0], now.lab, p) < nearest) continue;
    const { off, span } = between(now, p, ...sides);
    if (off >= STEP_SHARE * span) most = Math.max(most, off);
  }
  return { edge, off: most };
}

/**
 * Halos and flattened texture of `result` against `photo` (the same size:
 * the picture without its layers). Halo amounts are how far off (Oklab ×
 * 100, about ΔE); flattened ones the % of the photo's texture left. None
 * when the two are not the same size. The edges of what was `lifted` are
 * held against those it had where it was: what it has of the background
 * there with it is a halo, its own rim isn't.
 */
export function qualityOf(
  result: Pixels,
  photo: Pixels,
  lifted?: Lifted,
): Quality {
  const { width, height } = result;
  if (width !== photo.width || height !== photo.height || width < 8) {
    return NO_QUALITY;
  }
  const now = labOf(result);
  const was = labOf(photo);
  const source = lifted && labOf(lifted.photo);
  const nowFaces = gradientsOf(now.lab, width, height);
  const wasFaces = gradientsOf(was.lab, width, height);
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const edges = new Float32Array(columns * rows);
  const halos = new Float32Array(columns * rows);
  const off = new Float32Array(columns * rows);
  const texture = new Float32Array(columns * rows * 2);
  const change = new Float32Array(columns * rows * 2);
  const counted = new Float32Array(columns * rows);
  const seams = new Float32Array(columns * rows);
  const seamChange = new Float32Array(columns * rows);
  const reaches = [
    ...new Set(
      SEAM_REACHES.map((share) =>
        Math.max(SEAM_LEAST, Math.round(share * Math.min(width, height))),
      ),
    ),
  ];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (!now.seen[p] || !was.seen[p]) continue;
      const block = Math.floor(y / BLOCK) * columns + Math.floor(x / BLOCK);
      const L = (lab: Float32Array, q: number) => lab[q * 3];
      // Texture: how much each pixel's lightness stands out from its four.
      for (const [k, lab] of [
        [0, now.lab],
        [1, was.lab],
      ] as const) {
        const lap =
          4 * L(lab, p) -
          L(lab, p - 1) -
          L(lab, p + 1) -
          L(lab, p - width) -
          L(lab, p + width);
        texture[block * 2 + k] += Math.abs(lap) / 4;
      }
      change[block * 2] += Math.abs(L(now.lab, p) - L(was.lab, p));
      change[block * 2 + 1] += Math.hypot(
        now.lab[p * 3 + 1] - was.lab[p * 3 + 1],
        now.lab[p * 3 + 2] - was.lab[p * 3 + 2],
      );
      counted[block] += 1;
      // A seam, across or down: every other pixel each way is enough.
      if (!(x & 1) && !(y & 1)) {
        let seam = 0;
        for (const reach of reaches) {
          if (!seam && x >= reach && x < width - reach) {
            seam = seamAt(now, was, p, p - reach, p + reach, width);
          }
          if (!seam && y >= reach && y < height - reach) {
            seam = seamAt(now, was, p, p - reach * width, p + reach * width, 1);
          }
        }
        if (seam) {
          seams[block] += 4;
          seamChange[block] += 4 * seam;
        }
      }
      // A halo is judged where the photo had an edge too: an edge made new
      // (text, a shadow, a stroke) is meant.
      // Each test counts by a soft weight round its threshold, so a small
      // change to the picture changes what is said a little (RT-26).
      const strength = Math.hypot(nowFaces.across[p], nowFaces.down[p]);
      if (!soft(strength, EDGE)) continue;
      const from = lifted?.from[p] ?? -1;
      // How strong the edge was, and how far off the layers made its color:
      // what the photo had is not theirs.
      let before = 0;
      let d = 0;
      let made = 0;
      if (lifted && source && from >= 0) {
        ({ edge: before, off: made } = broughtAlong(
          now,
          source,
          lifted,
          p,
          width,
          height,
        ));
        d = made;
      } else {
        // Counted among the block's edges as it was, noise's with them.
        const there = Math.hypot(wasFaces.across[p], wasFaces.down[p]);
        edges[block] += soft(strength, EDGE) * soft(there, EDGE / 2);
        const [hx, hy] = facingAt(wasFaces, width, height, x, y);
        before = Math.hypot(hx, hy);
        if (!soft(before, EDGE / 2)) continue;
        const [gx, gy] = facingAt(nowFaces, width, height, x, y);
        const faces = Math.hypot(gx, gy);
        // The same edge: a thing put here has its own, however they cross.
        if (Math.abs(gx * hx + gy * hy) < SAME_WAY * faces * before) continue;
        if (!faces) continue;
        const to = [gx / faces, gy / faces] as const;
        d = offLine(now, width, height, x, y, ...to);
        if (d) {
          const were = [hx / before, hy / before] as const;
          const had = offLine(was, width, height, x, y, ...were);
          if (had) d = offLine(now, width, height, x, y, ...to, had);
          made = d && d - had;
        }
      }
      const edge = soft(strength, EDGE) * soft(before, EDGE / 2);
      if (!edge) continue;
      if (from >= 0) edges[block] += edge;
      const weight = edge * soft(d, OFF) * soft(made, OFF * 0.6);
      if (!weight) continue;
      halos[block] += weight;
      off[block] += weight * made;
    }
  }
  const halo = new Float32Array(columns * rows);
  const flat = new Float32Array(columns * rows);
  const seamed = new Float32Array(columns * rows);
  for (let b = 0; b < columns * rows; b++) {
    if (seams[b] >= SEAM_PIXELS) seamed[b] = (seamChange[b] / seams[b]) * 100;
    if (halos[b] >= HALO_PIXELS && halos[b] >= HALO_SHARE * edges[b]) {
      halo[b] = (off[b] / halos[b]) * 100;
    }
    const n = counted[b];
    if (n < (BLOCK * BLOCK) / 2) continue;
    const kept = texture[b * 2] / n;
    const had = texture[b * 2 + 1] / n;
    if (
      had >= TEXTURE &&
      kept < had * KEPT &&
      change[b * 2] / n < NEW_LIGHT &&
      change[b * 2 + 1] / n < NEW_COLOR
    ) {
      // Never 0, which reads as not flagged.
      flat[b] = Math.max(1e-3, (kept / had) * 100);
    }
  }
  const all = {
    halo: regionsOf(halo, columns, rows, width, height, 1),
    flattened: regionsOf(flat, columns, rows, width, height, 2),
    seam: regionsOf(seamed, columns, rows, width, height, 2),
  };
  return {
    halo: all.halo.slice(0, MOST),
    flattened: all.flattened.slice(0, MOST),
    seam: all.seam.slice(0, MOST),
    more: {
      halo: Math.max(0, all.halo.length - MOST),
      flattened: Math.max(0, all.flattened.length - MOST),
      seam: Math.max(0, all.seam.length - MOST),
    },
  };
}

/** With more parts found flattened, said first. */
export function withFlattened(
  quality: Quality,
  found: readonly QualityRegion[],
): Quality {
  const all = [...found, ...quality.flattened];
  return {
    ...quality,
    flattened: all.slice(0, MOST),
    more: {
      ...quality.more,
      flattened: quality.more.flattened + Math.max(0, all.length - MOST),
    },
  };
}
