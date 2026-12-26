import { boundsOf, CLEAR, type LevelPixels, type Pixels } from './pixels';

/*
 * Spot healing chooses its own source: of the places around the spot, the
 * one whose surroundings look most like the spot's surroundings (texture
 * with its mean color taken out, since healing fixes the color anyway) and
 * whose inside is as busy as the surroundings (so a clean patch of skin
 * doesn't bring another blemish along). Nearer places win ties.
 */

/** Directions tried around the spot. */
const DIRECTIONS = 16;
/** Distances tried, in brush sizes (plus the ring) away. */
const DISTANCES = [1.1, 1.6, 2.3, 3.2];
/** Pixels each way tried around the best place found. */
const REFINE = 4;
/** How far another place is from those found before, in brush sizes. */
const APART = 0.6;
/** Pixels sampled at most for each comparison, evenly. */
const SAMPLES = 4000;

/** `mask` grown by `radius` pixels each way (a square brush), as 0/1. */
export function dilate(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const rows = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    let count = 0;
    const row = y * width;
    for (let x = 0; x < Math.min(radius, width); x++) count += mask[row + x];
    for (let x = 0; x < width; x++) {
      if (x + radius < width) count += mask[row + x + radius];
      if (x - radius - 1 >= 0) count -= mask[row + x - radius - 1];
      rows[row + x] = count > 0 ? 1 : 0;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x++) {
    let count = 0;
    for (let y = 0; y < Math.min(radius, height); y++) {
      count += rows[y * width + x];
    }
    for (let y = 0; y < height; y++) {
      if (y + radius < height) count += rows[(y + radius) * width + x];
      if (y - radius - 1 >= 0) count -= rows[(y - radius - 1) * width + x];
      out[y * width + x] = count > 0 ? 1 : 0;
    }
  }
  return out;
}

/** Every `step`-th index where `pick` holds, so at most about `SAMPLES`. */
function sampled(count: number, pick: (i: number) => boolean): Int32Array {
  const all: number[] = [];
  for (let i = 0; i < count; i++) if (pick(i)) all.push(i);
  const step = Math.max(1, Math.floor(all.length / SAMPLES));
  return Int32Array.from(all.filter((_, k) => k % step === 0));
}

/**
 * The offset, in whole pixels, a spot-healing stroke copies from: added to
 * a pixel of the spot, it gives the pixel copied. `picture` holds the spot
 * and room around it; `hole` marks the spot (1 inside); `brush` is the
 * brush diameter in pixels. Where the picture is clear counts for nothing
 * and is never copied. Null when no place nearby fits.
 */
export function spotOffset(
  picture: Pixels | LevelPixels,
  hole: Uint8Array,
  brush: number,
  /** Places found before: another is wanted, not one as good as on them. */
  without: readonly { dx: number; dy: number }[] = [],
): { dx: number; dy: number } | null {
  const { width, height, data } = picture;
  if (!boundsOf(hole, width, height)) return null;
  const band = Math.max(3, Math.round(brush * 0.35));
  const near = dilate(hole, width, height, band);
  const clear = (i: number) => data[i * 4 + 3] < CLEAR;
  const ring = sampled(
    width * height,
    (i) => near[i] === 1 && !hole[i] && !clear(i),
  );
  const inside = sampled(width * height, (i) => hole[i] === 1);
  if (!ring.length) return null;

  // The ring around the spot: its mean and how busy it is.
  const mean = [0, 0, 0];
  for (const i of ring) for (let c = 0; c < 3; c++) mean[c] += data[i * 4 + c];
  for (let c = 0; c < 3; c++) mean[c] /= ring.length;
  let busy = 0;
  for (const i of ring) {
    for (let c = 0; c < 3; c++) busy += (data[i * 4 + c] - mean[c]) ** 2;
  }
  busy = Math.sqrt(busy / ring.length / 3);

  const reach = brush + band;
  const shifted = new Int32Array(Math.max(ring.length, inside.length));
  /** How well copying from (dx, dy) would fit; lower is better. */
  const score = (dx: number, dy: number): number => {
    const shift = (i: number) => {
      const x = (i % width) + dx;
      const y = Math.floor(i / width) + dy;
      return x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x;
    };
    // The copy must come from outside the spot, and from the picture.
    const own = [0, 0, 0];
    for (let k = 0; k < inside.length; k++) {
      const j = shift(inside[k]);
      if (j < 0 || hole[j] || clear(j)) return Number.POSITIVE_INFINITY;
      shifted[k] = j;
      for (let c = 0; c < 3; c++) own[c] += data[j * 4 + c];
    }
    // How busy the copied inside is, against the ring.
    for (let c = 0; c < 3; c++) own[c] /= inside.length;
    let spread = 0;
    for (let k = 0; k < inside.length; k++) {
      const j = shifted[k] * 4;
      for (let c = 0; c < 3; c++) spread += (data[j + c] - own[c]) ** 2;
    }
    spread = Math.sqrt(spread / inside.length / 3);
    // How alike the rings are, their mean colors taken out.
    const theirs = [0, 0, 0];
    for (let k = 0; k < ring.length; k++) {
      const j = shift(ring[k]);
      if (j < 0 || clear(j)) return Number.POSITIVE_INFINITY;
      shifted[k] = j;
      for (let c = 0; c < 3; c++) theirs[c] += data[j * 4 + c];
    }
    for (let c = 0; c < 3; c++) theirs[c] /= ring.length;
    let texture = 0;
    for (let k = 0; k < ring.length; k++) {
      const i = ring[k] * 4;
      const j = shifted[k] * 4;
      for (let c = 0; c < 3; c++) {
        texture += (data[i + c] - mean[c] - (data[j + c] - theirs[c])) ** 2;
      }
    }
    texture /= ring.length * 3;
    const far = Math.hypot(dx, dy) / reach;
    return (texture + (spread - busy) ** 2) * (1 + 0.05 * far);
  };

  let best: { dx: number; dy: number } | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  const apart = Math.max(REFINE * 2, brush * APART);
  const consider = (dx: number, dy: number) => {
    if (without.some((at) => Math.hypot(at.dx - dx, at.dy - dy) < apart)) {
      return;
    }
    const value = score(dx, dy);
    if (value < bestScore) {
      bestScore = value;
      best = { dx, dy };
    }
  };
  for (const distance of DISTANCES) {
    for (let d = 0; d < DIRECTIONS; d++) {
      const angle = (d / DIRECTIONS) * Math.PI * 2;
      consider(
        Math.round(Math.cos(angle) * distance * reach),
        Math.round(Math.sin(angle) * distance * reach),
      );
    }
  }
  // Then a few pixels around the best, to fall in step with a pattern.
  const found: { dx: number; dy: number } | null = best;
  if (found) {
    const { dx, dy } = found;
    for (let y = -REFINE; y <= REFINE; y++) {
      for (let x = -REFINE; x <= REFINE; x++) consider(dx + x, dy + y);
    }
  }
  return best;
}
