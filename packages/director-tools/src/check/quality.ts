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
};

/** The side of a block the picture is judged in, in pixels. */
const BLOCK = 32;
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
/**
 * How alike (Oklab) the change on a seam's quieter side is a reach along the
 * seam one way or the other: where a change stops, what is left changed evenly (not
 * at all, or the rest's tint); a new sky's own clouds change everywhere.
 */
const STEADY = 0.03;
/** How far (Oklab a, b) the quieter side's color may have moved: a tint. */
const TINT = 0.05;
/** Seam pixels a block needs: more than a crisp edge's line of them. */
const SEAM_PIXELS = 64;
/** The most regions said of each. */
const MOST = 3;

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

/**
 * How far (Oklab) the color at (x, y) is off the line between the colors
 * `reach` pixels either side of it along (nx, ny): the most of `SIDES`
 * that is off by `STEP_SHARE` of that step.
 */
function offLine(
  { lab, seen }: Lab,
  width: number,
  height: number,
  x: number,
  y: number,
  nx: number,
  ny: number,
): number {
  const p = (y * width + x) * 3;
  let most = 0;
  for (const reach of SIDES) {
    const ax = Math.round(x - nx * reach);
    const ay = Math.round(y - ny * reach);
    const bx = Math.round(x + nx * reach);
    const by = Math.round(y + ny * reach);
    if (ax < 0 || ay < 0 || bx < 0 || by < 0) continue;
    if (ax >= width || bx >= width || ay >= height || by >= height) continue;
    const a = ay * width + ax;
    const b = by * width + bx;
    if (!seen[a] || !seen[b]) continue;
    let along = 0;
    let span = 0;
    for (let c = 0; c < 3; c++) {
      const ab = lab[b * 3 + c] - lab[a * 3 + c];
      along += (lab[p + c] - lab[a * 3 + c]) * ab;
      span += ab * ab;
    }
    const t = span > 1e-9 ? Math.max(0, Math.min(1, along / span)) : 0;
    let off = 0;
    for (let c = 0; c < 3; c++) {
      const on =
        lab[a * 3 + c] + t * (lab[b * 3 + c] - lab[a * 3 + c]) - lab[p + c];
      off += on * on;
    }
    const distance = Math.sqrt(off);
    if (distance < STEP_SHARE * Math.sqrt(span)) continue;
    most = Math.max(most, distance);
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
 * How differently the two sides of a soft seam through `p` changed, or 0
 * when there is none: the photo even from `a` to `b`, the sides changed
 * differently, in color too (a new sky beside the old one, tinted or not),
 * `p` part way between, and the quieter side only tinted, and changed
 * alike `side` away along the seam one way or the other.
 */
function seamAt(
  now: Lab,
  was: Lab,
  p: number,
  a: number,
  b: number,
  side: number,
): number {
  if (!now.seen[a] || !now.seen[b] || !was.seen[a] || !was.seen[b]) return 0;
  if (distance(was.lab, a, was.lab, b) > EVEN) return 0;
  if (distance(was.lab, p, was.lab, a) > EVEN) return 0;
  // Each side's change, and how it differs from one side to the other.
  let apart = 0;
  let color = 0;
  let along = 0;
  let changedA = 0;
  let changedB = 0;
  for (let c = 0; c < 3; c++) {
    const da = now.lab[a * 3 + c] - was.lab[a * 3 + c];
    const db = now.lab[b * 3 + c] - was.lab[b * 3 + c];
    const differs = db - da;
    apart += differs * differs;
    if (c) color += differs * differs;
    along += (now.lab[p * 3 + c] - was.lab[p * 3 + c] - da) * differs;
    changedA += da * da;
    changedB += db * db;
  }
  if (apart < SEAM_CHANGE * SEAM_CHANGE || color < SEAM_COLOR * SEAM_COLOR) {
    return 0;
  }
  const t = along / apart;
  if (t <= 0.2 || t >= 0.8) return 0;
  const quiet = changedA < changedB ? a : b;
  // Its color is the photo's, at most tinted: a new sky's glow, straight
  // across, has colors of its own either side.
  const tinted = Math.hypot(
    now.lab[quiet * 3 + 1] - was.lab[quiet * 3 + 1],
    now.lab[quiet * 3 + 2] - was.lab[quiet * 3 + 2],
  );
  if (tinted > TINT) return 0;
  return steady(now, was, quiet, side) ? Math.sqrt(apart) : 0;
}

/**
 * Whether the change at `q` is the change `side` away one way or the other
 * (a post or a cable may stand on one side).
 */
function steady(now: Lab, was: Lab, q: number, side: number): boolean {
  for (const r of [q - side, q + side]) {
    if (!now.seen[r] || !was.seen[r]) continue;
    let unlike = 0;
    for (let c = 0; c < 3; c++) {
      const d =
        now.lab[r * 3 + c] -
        was.lab[r * 3 + c] -
        (now.lab[q * 3 + c] - was.lab[q * 3 + c]);
      unlike += d * d;
    }
    if (unlike <= STEADY * STEADY) return true;
  }
  return false;
}

/** Flagged blocks joined where they touch, the biggest first, as parts of the picture. */
function regionsOf(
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
    .slice(0, MOST)
    .map(({ area, amount }) => ({ area, amount }));
}

/**
 * Halos and flattened texture of `result` against `photo` (the same size:
 * the picture without its layers). Halo amounts are how far off (Oklab ×
 * 100, about ΔE); flattened ones the % of the photo's texture left. None
 * when the two are not the same size.
 */
export function qualityOf(result: Pixels, photo: Pixels): Quality {
  const { width, height } = result;
  if (width !== photo.width || height !== photo.height || width < 8) {
    return { halo: [], flattened: [], seam: [] };
  }
  const now = labOf(result);
  const was = labOf(photo);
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
          const across = x >= reach && x < width - reach;
          const down = y >= reach && y < height - reach;
          if (!seam && across && down) {
            seam = seamAt(now, was, p, p - reach, p + reach, reach * width);
          }
          if (!seam && across && down) {
            const by = reach * width;
            seam = seamAt(now, was, p, p - by, p + by, reach);
          }
        }
        if (seam) {
          seams[block] += 4;
          seamChange[block] += 4 * seam;
        }
      }
      // A halo is judged where the photo had an edge too: an edge made new
      // (text, a shadow, a stroke) is meant.
      const [gx, gy] = gradientAt(now.lab, width, x, y);
      const strength = Math.hypot(gx, gy);
      if (strength < EDGE) continue;
      const [hx, hy] = gradientAt(was.lab, width, x, y);
      const before = Math.hypot(hx, hy);
      if (before < EDGE / 2) continue;
      edges[block] += 1;
      const d = offLine(now, width, height, x, y, gx / strength, gy / strength);
      if (d < OFF) continue;
      const ds = offLine(was, width, height, x, y, hx / before, hy / before);
      if (d - ds < OFF * 0.6) continue;
      halos[block] += 1;
      off[block] += d;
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
  return {
    halo: regionsOf(halo, columns, rows, width, height, 1).map(
      ({ area, amount }) => ({ area, amount: Math.round(amount) }),
    ),
    flattened: regionsOf(flat, columns, rows, width, height, 2).map(
      ({ area, amount }) => ({ area, amount: Math.round(amount) }),
    ),
    seam: regionsOf(seamed, columns, rows, width, height, 2).map(
      ({ area, amount }) => ({ area, amount: Math.round(amount) }),
    ),
  };
}
