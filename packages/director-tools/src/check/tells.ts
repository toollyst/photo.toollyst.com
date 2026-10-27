// Where a picture was touched, read from the picture alone, as a sharp-eyed
// viewer would find it: a part whose noise is not the camera's noise at
// that brightness, a part quieter than its neighbours of its kind, a part
// where the JPEG grid every other part carries is gone or out of step. A
// retouch passes when none is found. Pure; what it takes is in scales.ts.

import type { Pixels } from '@photo/engine';

import { detailMatch } from './detail';
import { deviationOf, flatness, residual } from './noise';
import { type QualityRegion, regionOnly, regionsOf } from './regions';
import {
  isMeasureProblem,
  lightness,
  type Mask,
  type MeasureProblem,
  median,
  readable,
  sizeProblem,
} from './scales';

/** The side of the blocks judged, in pixels: four of the JPEG grid's cells, enough pixels for a block's noise to be read within about a tenth. */
const BLOCK = 32;
/** The JPEG grid's cell. */
const GRID = 8;
/**
 * The least share of a block's pixels that are flat and readable for its
 * noise to be read: a quarter of 32 × 32 is 256 pixels, its noise within
 * about a twentieth, so a block half texture is still read by its flat part.
 */
const FLAT_LEAST = 0.25;
/**
 * Noise outside this share of its neighbours' (either way) is not theirs.
 * One camera's noise at one brightness is the same over the frame, and a
 * block's estimate wanders by about a tenth; twice or half is another
 * source (a fill, a paste, a denoised patch).
 */
const NOISE_OFF = 2;
/**
 * Neighbours of a brightness within this of a block's are compared with
 * it: noise grows with the light (shot noise, as its square root), and
 * within 0.15 of lightness it changes by well under the `NOISE_OFF` mark.
 */
const SAME_LIGHT = 0.15;
/** A picture has a grid when its steps on the grid lead the rest by this share (and surely): under it a grid is too faint to be lost by anything. */
const GRID_LEAST = 0.06;
/**
 * How many standard errors a lead must stand off to be sure: the
 * picture's grid above nothing, and a window's mark for lost (`GRID_LOST`
 * of the picture's lead) below what the window should show, so an
 * untouched window falls under it about once in a thousand. A window of
 * heavy texture, whose steps spread too much for that, is not judged.
 */
const GRID_SURE = 3;
/** A window has lost the grid when its lead is under this share of the picture's: past what a JPEG's quantisation varies it by from block to block. */
const GRID_LOST = 0.5;
/** Steps under this on average (0–1 of lightness, a quarter of a level) are a flat window: nothing to read a grid in. */
const STEP_FLOOR = 0.25 / 255;

export type Tell = 'noise' | 'detail' | 'grid';

export type Tells = {
  /** Where it was touched, each with what gives it away and how much (the largest of its tells, %), the biggest first. */
  places: (QualityRegion & { by: Tell[] })[];
  /** The JPEG grid the picture carries: where its lines fall (0–7 across and down) and how much more its steps are on it than off it. Null when it has none. */
  grid: { x: number; y: number; strength: number } | null;
  /** The tells not judged, and why. */
  notJudged: Partial<Record<Tell, string>>;
};

type PhaseSteps = {
  sum: Float64Array;
  squares: Float64Array;
  count: Float64Array;
};

/** The steps across columns (or rows) of a part at each of the grid's 8 phases, between readable pixels only. */
function phaseSteps(
  light: Float32Array,
  ok: Mask,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  down: boolean,
): PhaseSteps {
  const sum = new Float64Array(GRID);
  const squares = new Float64Array(GRID);
  const count = new Float64Array(GRID);
  for (let y = Math.max(1, y0); y < y1; y++) {
    for (let x = Math.max(1, x0); x < x1; x++) {
      const p = y * width + x;
      const q = down ? p - width : p - 1;
      if (!ok[p] || !ok[q]) continue;
      const step = Math.abs(light[p] - light[q]);
      const phase = (down ? y : x) % GRID;
      sum[phase] += step;
      squares[phase] += step * step;
      count[phase] += 1;
    }
  }
  return { sum, squares, count };
}

/**
 * The steps at `phase` against the others': how much they lead (0–1 of
 * lightness), the standard error of that lead, and the mean of them all.
 * Null with too few steps to say.
 */
function leadOf({ sum, squares, count }: PhaseSteps, phase: number) {
  let offSum = 0;
  let offSquares = 0;
  let offCount = 0;
  for (let i = 0; i < GRID; i++) {
    if (i === phase) continue;
    offSum += sum[i];
    offSquares += squares[i];
    offCount += count[i];
  }
  const on = count[phase];
  if (on < 16 || offCount < 16) return null;
  const onMean = sum[phase] / on;
  const offMean = offSum / offCount;
  const onVar = Math.max(0, squares[phase] / on - onMean * onMean);
  const offVar = Math.max(0, offSquares / offCount - offMean * offMean);
  return {
    lead: onMean - offMean,
    error: Math.sqrt(onVar / on + offVar / offCount),
    off: offMean,
    mean: (sum[phase] + offSum) / (on + offCount),
  };
}

/** The phase whose steps lead most. */
function bestPhase(steps: PhaseSteps) {
  let best = 0;
  let most = -Infinity;
  for (let phase = 0; phase < GRID; phase++) {
    const lead = leadOf(steps, phase)?.lead ?? -Infinity;
    if (lead > most) {
      most = lead;
      best = phase;
    }
  }
  return best;
}

/**
 * Where `picture` was touched, without the picture before. Noise: blocks
 * of 32 px whose noise (read in their flat pixels, clipped and
 * transparent ones left out) is more than twice or under half that of the
 * blocks around them of a like brightness. Detail: parts whose detail is
 * over 40 % under that of their neighbours of their kind, only with
 * `kinds` (`detailMatch`); without them a sky or a soft background would
 * read as touched, so it is not judged. Grid, when the picture carries a
 * JPEG grid: 64 px windows (a block at a time, the last flush with the
 * picture's edge) where under half of it shows, judged only where the
 * window has steps to read (not flat or clipped) and the grid would stand
 * out of its texture. Touching places are joined; each says which tells
 * it has. A problem when the kinds are not the picture's size.
 */
export function findTells(
  picture: Pixels,
  options: { kinds?: Uint16Array } = {},
): Tells | MeasureProblem {
  const problem = sizeProblem(picture, { kinds: options.kinds });
  if (problem) return problem;
  const { width, height } = picture;
  const light = lightness(picture);
  const ok = readable(picture);
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const n = columns * rows;
  const flags: Record<Tell, Float32Array> = {
    noise: new Float32Array(n),
    detail: new Float32Array(n),
    grid: new Float32Array(n),
  };
  const notJudged: Tells['notJudged'] = {};
  // Noise per block, from its flat, readable pixels.
  const flat = flatness(light, width, height);
  const res = residual(light, width, height);
  const noise = new Float32Array(n).fill(-1);
  const bright = new Float32Array(n);
  for (let b = 0; b < n; b++) {
    const bx = (b % columns) * BLOCK;
    const by = Math.floor(b / columns) * BLOCK;
    let total = 0;
    let many = 0;
    let sum = 0;
    let read = 0;
    for (let y = by; y < Math.min(height, by + BLOCK); y++) {
      for (let x = bx; x < Math.min(width, bx + BLOCK); x++) {
        const p = y * width + x;
        if (!ok[p]) continue;
        total += light[p];
        many += 1;
        if (!flat[p]) continue;
        sum += Math.abs(res[p]);
        read += 1;
      }
    }
    bright[b] = many ? total / many : 0;
    const size =
      (Math.min(width, bx + BLOCK) - bx) * (Math.min(height, by + BLOCK) - by);
    if (read >= FLAT_LEAST * size) noise[b] = deviationOf(sum, read);
  }
  const span = 4;
  for (let b = 0; b < n; b++) {
    if (noise[b] < 0) continue;
    const bx = b % columns;
    const by = Math.floor(b / columns);
    const list: number[] = [];
    for (let y = by - span; y <= by + span; y++) {
      for (let x = bx - span; x <= bx + span; x++) {
        if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
        if (Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1) continue;
        const o = y * columns + x;
        if (noise[o] >= 0 && Math.abs(bright[o] - bright[b]) <= SAME_LIGHT) {
          list.push(noise[o]);
        }
      }
    }
    const expected = median(list);
    // Four or more, so one odd neighbour does not set what is expected;
    // next to no noise anywhere around (a clean render) has none to keep.
    if (list.length < 4 || expected < 0.5 / 255) continue;
    const share = noise[b] / expected;
    if (share < 1 / NOISE_OFF) flags.noise[b] = (1 - share) * 100;
    else if (share > NOISE_OFF) {
      flags.noise[b] = Math.min(999, (share - 1) * 100);
    }
  }
  // Detail: the weak parts, on these blocks; only against their own kind.
  const detail = detailMatch(picture, { kinds: options.kinds });
  if (isMeasureProblem(detail)) return detail;
  if (detail.notJudged) notJudged.detail = detail.notJudged;
  for (const { area, amount } of [...detail.fine.weak, ...detail.middle.weak]) {
    const x0 = Math.floor((area.x * width) / BLOCK);
    const y0 = Math.floor((area.y * height) / BLOCK);
    const x1 = Math.ceil(((area.x + area.width) * width) / BLOCK);
    const y1 = Math.ceil(((area.y + area.height) * height) / BLOCK);
    for (let y = y0; y < Math.min(rows, y1); y++) {
      for (let x = x0; x < Math.min(columns, x1); x++) {
        const b = y * columns + x;
        flags.detail[b] = Math.max(flags.detail[b], amount);
      }
    }
  }
  // The JPEG grid: the picture's, then each window's at its phase.
  const across = phaseSteps(light, ok, width, 0, 0, width, height, false);
  const downs = phaseSteps(light, ok, width, 0, 0, width, height, true);
  const px = bestPhase(across);
  const py = bestPhase(downs);
  const picA = leadOf(across, px);
  const picD = leadOf(downs, py);
  const sure = (lead: ReturnType<typeof leadOf>) =>
    !!lead &&
    lead.off > 0 &&
    lead.lead / lead.off >= GRID_LEAST &&
    lead.lead >= GRID_SURE * lead.error;
  const grid =
    picA && picD && sure(picA) && sure(picD)
      ? {
          x: px,
          y: py,
          strength:
            Math.round(
              Math.min(picA.lead / picA.off, picD.lead / picD.off) * 100,
            ) / 100,
        }
      : null;
  if (grid && picA && picD) {
    const pictureLead = (picA.lead + picD.lead) / 2;
    const seen = new Set<string>();
    for (let b = 0; b < n; b++) {
      const x0 = Math.max(
        0,
        Math.min((b % columns) * BLOCK, width - 2 * BLOCK),
      );
      const y0 = Math.max(
        0,
        Math.min(Math.floor(b / columns) * BLOCK, height - 2 * BLOCK),
      );
      if (seen.has(`${x0},${y0}`)) continue;
      seen.add(`${x0},${y0}`);
      const x1 = Math.min(width, x0 + 2 * BLOCK);
      const y1 = Math.min(height, y0 + 2 * BLOCK);
      const a = leadOf(phaseSteps(light, ok, width, x0, y0, x1, y1, false), px);
      const d = leadOf(phaseSteps(light, ok, width, x0, y0, x1, y1, true), py);
      if (!a || !d) continue;
      if ((a.mean + d.mean) / 2 < STEP_FLOOR) continue;
      const lead = (a.lead + d.lead) / 2;
      const error = Math.sqrt(a.error ** 2 + d.error ** 2) / 2;
      if (pictureLead * (1 - GRID_LOST) < GRID_SURE * error) continue;
      if (lead >= GRID_LOST * pictureLead) continue;
      const lost = Math.max(1, (1 - Math.max(0, lead) / pictureLead) * 100);
      for (let y = Math.floor(y0 / BLOCK); y * BLOCK < y1; y++) {
        for (let x = Math.floor(x0 / BLOCK); x * BLOCK < x1; x++) {
          const o = y * columns + x;
          flags.grid[o] = Math.max(flags.grid[o], lost);
        }
      }
    }
  }
  const any = new Float32Array(n);
  for (let b = 0; b < n; b++) {
    any[b] = Math.max(flags.noise[b], flags.detail[b], flags.grid[b]);
  }
  const places = regionsOf(any, columns, rows, BLOCK, width, height, 1).map(
    (place) => ({
      ...regionOnly(place),
      by: (Object.keys(flags) as Tell[]).filter((tell) =>
        place.blocks.some((b) => flags[tell][b] > 0),
      ),
    }),
  );
  return { places, grid, notJudged };
}
