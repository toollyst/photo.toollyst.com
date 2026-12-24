import {
  fixedAt,
  floorDiv,
  type Grid,
  HOLE,
  type IO,
  type KernelSpec,
  roundDiv,
  storeAsIs,
  storeFixed,
  type U,
} from './kernels';
import { SMALLEST, SMALLEST_SWEEPS, SWEEPS } from './membrane';
import type { Runner } from './patch-match-parallel';
import type { PixelBox } from './pixels';

/*
 * A fill brought to the light round it. A patch takes its colors with it,
 * so where a picture's light changes steeply (a dusk sky) the fill meets
 * it with a step, and two parts of the fill copied from two places meet
 * with another. Once everything is filled the low tones of the fill are
 * bent to what is round it, as the healing brush bends a copy
 * (`membrane.ts`): the smoothest surface through what the fill is off by
 * at its edge, but jumping between two cells of it by as much as their
 * tones step falsely, is added to it. The picture round the fill and
 * every alpha stay as they are.
 *
 * Worked out in cells of 8 × 8 px from the picture's top left (the depth a
 * fill goes wrong within is a patch's, not the picture's), themselves four
 * small cells of 4 × 4: over so many pixels a camera's grain is nearly
 * gone, a pattern is not.
 *
 * - At the edge (`edges`): a plane through the picture's small cells within
 *   24 px, and how far the fill's lie from it. Believed (a weight) as far
 *   as both lie flat and the step is a small one: brick against mortar,
 *   a window against its wall are content, not light. What is spread like
 *   grain, each small cell its own, is let be spread farther than what is
 *   a pattern, its neighbours moving together. A cell not believed holds
 *   the surface at 0: the fill there stays as it is.
 * - Within (`jumps`): two smooth neighbour cells of the fill whose tones
 *   step by more than the picture's do near by (`slopes`, brought in by
 *   the same surface) step falsely by the rest.
 * - The surface (`coarsen` … `relax`): solved coarse to fine, as
 *   `solveMembrane` is and with its sweeps, in whole numbers.
 *
 * Kernels as the fill's own (`patch-match-parallel.ts`), whole numbers
 * that fit 32 bits: `render/gpu/fill-match.ts` writes each in WGSL, to the
 * bit the same. A fill does this at its end (`runFill`); one in pieces
 * once more, over the whole picture, when all are filled
 * (`stack/fill-edges.ts`): the pieces step from each other a little.
 */

/** A cell's side in pixels, and a small cell's. */
export const CELL = 8;
const SMALL = 4;
/** A level (1/255) in fixed point. */
export const LEVEL = 257;
/** A weight of 1. */
const WHOLE = 4096;
/** Alpha (0–1) from which a pixel is picture round a fill: what Fill Edges does not fill. */
export const SHOWN_ALPHA = Math.fround(128 / 255);

/** Pixels a small cell's mean is made of at least (half of it). */
export const SMALL_LEAST = 8;
/** Pixels of the fill, and of the picture in it or beside it, that make a cell one of the edge. */
export const EDGE_LEAST = 8;
/** Pixels of the fill in a cell that steps from its neighbours (a quarter of it). */
export const OWN_LEAST = 16;
/** Pixels of the picture in a cell whose slope is the picture's (nine tenths of it). */
export const PICTURE_LEAST = 58;
/** Small cells of each side a plane is laid through and measured on. */
export const PLANE_LEAST = 8;
/** Small cells a side of the square round a cell that is measured: 24 px each way from its middle. */
export const ROUND = 12;
/** Of those, how many lie before the cell's own two. */
export const BEFORE = ROUND / 2 - 1;
/** Pairs of neighbours a correlation is worked out from: more than this. */
export const PAIRS = 8;
/** The neighbours it is worked out with, each once: across, down and the two slants. */
const WAYS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
] as const;
/** Cells round the fill the picture's slopes are taken in. */
export const NEAR = 2;
/** Sweeps a level when the slopes are brought in: a rough size is enough. */
const SLOPE_SWEEPS = 1;
/** A surface's fourth number where every channel is known. */
const ALL_KNOWN = 7;

/** Mean step of a cell's small cells: smooth up to the first, not at all from the second (levels in fixed point). */
export const SMOOTH = [386, 771] as const;
/** The size of a step: light up to the first, content from the second (18 and 36 levels in fixed point). */
export const STEP = [18 * LEVEL, 36 * LEVEL] as const;
/** The spread round the plane, in 1/128 levels: flat up to 1.5 levels for a pattern, 4.5 for grain, not at all from twice that. */
export const SPREAD = { pattern: 192, grain: 576 };
/** The correlation of neighbours, in 1/256ths: grain up to 0.4, a pattern from 0.55. */
export const ALIKE = [102, 141] as const;
/** One side's spread over the other's, in 1/256ths: grain up to 3 times, a pattern from 4.5. */
export const APART = [768, 1152] as const;
/** The least spread one is compared with: a tenth of a level, in 1/128ths. */
export const SPREAD_LEAST = 13;

/** Bytes a pixel of the picture the match holds beside it: at most, and once the surface is solved. */
const MEASURED_BYTES = 3;
const SOLVED_BYTES = 0.5;

/** 1 up to `from`, 0 from `to`, straight between, in `WHOLE`ths. */
function ramp(v: number, [from, to]: readonly [number, number]): number {
  if (v <= from) return WHOLE;
  if (v >= to) return 0;
  return roundDiv((to - v) * WHOLE, to - from);
}

/** Of `WHOLE`ths: `a` × `b`. */
const times = (a: number, b: number) => (a * b + WHOLE / 2) >> 12;

const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));

/** `f` / 4096 × `g`, `f` at most 2^18 in size: in two parts, so neither passes 32 bits. */
const scaled = (f: number, g: number) =>
  f * (g >> 12) + ((f * (g & 4095) + 2048) >> 12);

/** `a` / `b` in 4096ths, b > 0. */
function ratio(a: number, b: number): number {
  const q = floorDiv(a, b);
  return q * 4096 + roundDiv((a - q * b) * 4096, b);
}

/** ⌊√v⌋ for 0 ≤ v < 2^30. */
function rootOf(v: number): number {
  let root = 0;
  for (let bit = 1 << 14; bit; bit >>= 1) {
    if ((root + bit) * (root + bit) <= v) root += bit;
  }
  return root;
}

function bitsIn(v: number): number {
  let n = v - ((v >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/** Filled pixels of cell `c`. */
const filledIn = (holes: Grid, c: number) =>
  bitsIn(holes.data[c * 2]) + bitsIn(holes.data[c * 2 + 1]);

/** Number `i` of a list of signed ones. */
const signedAt = (grid: Grid, i: number) => grid.data[i] | 0;

/** Where pixel (x, y) is in `holes`, 64 bits a cell, `cellsW` cells across: its word, eight columns of four rows, and its bit there. */
const wordOf = (cellsW: number, x: number, y: number) =>
  ((y >> 3) * cellsW + (x >> 3)) * 2 + ((y >> 2) & 1);
const bitOf = (x: number, y: number) => (y & 3) * 8 + (x & 7);

/** Marks pixel (x, y) as filled in `holes`, 64 bits a cell, `cellsW` cells across. */
export function markFilled(
  holes: Uint32Array,
  cellsW: number,
  x: number,
  y: number,
) {
  holes[wordOf(cellsW, x, y)] |= 1 << bitOf(x, y);
}

/** Whether pixel (x, y) is marked in `holes` (`markFilled`). */
export const isMarked = (
  holes: Uint32Array,
  cellsW: number,
  x: number,
  y: number,
) => ((holes[wordOf(cellsW, x, y)] >>> bitOf(x, y)) & 1) === 1;

/** How many pixels of `box` are marked in `holes`, a word at a time. */
export function markedIn(
  holes: Uint32Array,
  cellsW: number,
  box: PixelBox,
): number {
  const [right, bottom] = [box.x + box.width, box.y + box.height];
  let count = 0;
  for (let y = box.y & ~3; y < bottom; y += 4) {
    let rows = 0;
    for (let row = 0; row < 4; row++) {
      if (y + row >= box.y && y + row < bottom) rows |= 0xff << (row * 8);
    }
    for (let x = box.x & ~7; x < right; x += 8) {
      const word = holes[wordOf(cellsW, x, y)];
      if (!word) continue;
      const from = 0xff << Math.max(0, box.x - x);
      const to = 0xff >> Math.max(0, x + 8 - right);
      count += bitsIn(word & rows & Math.imul(from & to & 0xff, 0x01010101));
    }
  }
  return count;
}

/** Where small cell `i` of the `ROUND` in a row lies from the cell's middle, in half small cells: odd, ±11. */
const placeOf = (i: number) => 2 * i - (ROUND - 1);

/** The cells of a picture, across and down. */
export const cellsOf = (width: number, height: number) => ({
  cellsW: Math.ceil(width / CELL),
  cellsH: Math.ceil(height / CELL),
});

/** How the fill lies to the picture's plane at a cell: what to add to it a channel, both sides' spreads (1/128 levels) and how alike the picture's neighbours are (1/256ths). */
export type EdgeStep = {
  step: [number, number, number];
  outer: number;
  inner: number;
  alike: number;
};

/**
 * The step at cell (cx, cy), measured in the 12 × 12 small cells round it;
 * null when either side has too few.
 *
 * The plane is least squares in whole numbers: places from the cell's
 * middle in half small cells (odd, ±11), values less their mean held to
 * ±64 levels, the slopes' two equations with the mean taken out, 16 times,
 * eliminated from the larger diagonal. A little is added to that diagonal
 * (a quarter a small cell), so a thin side says no slope. What is left is
 * held to ±32 levels in 1/32 levels for the squares.
 */
export function stepAt(
  outer: Grid,
  inner: Grid,
  cx: number,
  cy: number,
): EdgeStep | null {
  const at = [-1, -1].map(() => new Int32Array(ROUND * ROUND).fill(-1));
  let n = 0;
  let m = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let j = 0; j < ROUND; j++) {
    for (let i = 0; i < ROUND; i++) {
      const x = cx * 2 - BEFORE + i;
      const y = cy * 2 - BEFORE + j;
      if (x < 0 || y < 0 || x >= outer.width || y >= outer.height) continue;
      const p = (y * outer.width + x) * 4;
      if (fixedAt(outer, p + 3) >= SMALL_LEAST) {
        const [px, py] = [placeOf(i), placeOf(j)];
        at[0][j * ROUND + i] = p;
        n++;
        sx += px;
        sy += py;
        sxx += px * px;
        sxy += px * py;
        syy += py * py;
      }
      if (fixedAt(inner, p + 3) >= SMALL_LEAST) {
        at[1][j * ROUND + i] = p;
        m++;
      }
    }
  }
  if (n < PLANE_LEAST || m < PLANE_LEAST) return null;
  const a = 16 * (sxx + n) - roundDiv(16 * sx * sx, n);
  const b = 16 * sxy - roundDiv(16 * sx * sy, n);
  const d = 16 * (syy + n) - roundDiv(16 * sy * sy, n);
  const [first, second] = d > a ? [d, a] : [a, d];
  const f = roundDiv(b * 4096, first);
  const rest = second - roundDiv(f * b, 4096);
  const step: [number, number, number] = [0, 0, 0];
  const left = [0, 1, 2].map(() => new Int32Array(ROUND * ROUND));
  const squares = [0, 0, 0];
  let within = 0;
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let k = 0; k < at[0].length; k++) {
      if (at[0][k] >= 0) sum += fixedAt(outer, at[0][k] + c);
    }
    const mean = roundDiv(sum, n);
    let t = 0;
    let gx = 0;
    let gy = 0;
    for (let k = 0; k < at[0].length; k++) {
      if (at[0][k] < 0) continue;
      const v = clamp(fixedAt(outer, at[0][k] + c) - mean, 64 * LEVEL);
      t += v;
      gx += placeOf(k % ROUND) * v;
      gy += placeOf(Math.floor(k / ROUND)) * v;
    }
    gx -= roundDiv(sx * t, n);
    gy -= roundDiv(sy * t, n);
    // Slopes half a small cell, 256 times.
    const [g, h] = d > a ? [gy, gx] : [gx, gy];
    const last = ratio(h - scaled(f, g), rest);
    const lead = ratio(g - scaled(b, last), first);
    const [across, down] = d > a ? [last, lead] : [lead, last];
    const base =
      mean +
      roundDiv(t - roundDiv(sx * across, 256) - roundDiv(sy * down, 256), n);
    /** How far a value lies from the plane. */
    const off = (side: 0 | 1, k: number) =>
      fixedAt(side ? inner : outer, at[side][k] + c) -
      base -
      roundDiv(
        placeOf(k % ROUND) * across + placeOf(Math.floor(k / ROUND)) * down,
        256,
      );
    let apart = 0;
    for (let k = 0; k < at[1].length; k++) {
      if (at[1][k] >= 0) apart += clamp(off(1, k), 64 * LEVEL);
    }
    apart = roundDiv(apart, m);
    step[c] = -apart;
    const fine = (v: number) =>
      clamp(roundDiv(clamp(v, 33 * LEVEL) * 32, LEVEL), 1024);
    let inside = 0;
    for (let k = 0; k < at[0].length; k++) {
      if (at[0][k] >= 0) {
        const e = fine(off(0, k));
        left[c][k] = e;
        squares[c] += e * e;
      }
      if (at[1][k] >= 0) {
        const e = fine(off(1, k) - apart);
        inside += e * e;
      }
    }
    squares[c] = roundDiv(squares[c], n);
    within = Math.max(within, roundDiv(inside, m));
  }
  // How much the picture's small cells move with the next one, the three
  // colors together: across, down and the two slants, the greatest of
  // either sign. Nothing to say counts as a pattern.
  const all = squares[0] + squares[1] + squares[2];
  let alike = -1;
  for (const [dx, dy] of WAYS) {
    let sum = 0;
    let pairs = 0;
    for (let j = 0; j < ROUND; j++) {
      for (let i = 0; i + dx < ROUND; i++) {
        if (j + dy < 0 || j + dy >= ROUND) continue;
        const k = j * ROUND + i;
        const next = (j + dy) * ROUND + i + dx;
        if (at[0][k] < 0 || at[0][next] < 0) continue;
        for (let c = 0; c < 3; c++) sum += left[c][k] * left[c][next];
        pairs++;
      }
    }
    if (!all || pairs <= PAIRS) continue;
    const both = Math.min(Math.abs(roundDiv(sum, pairs)), all);
    alike = Math.max(alike, roundDiv(both * 256, all));
  }
  return {
    step,
    outer: rootOf(Math.max(...squares) * 16),
    inner: rootOf(within * 16),
    alike: alike < 0 ? 256 : alike,
  };
}

/** How far a step is believed to be the light's (in `WHOLE`ths): both sides flat, for grain or for a pattern, and the step small. */
export function belief({ step, outer, inner, alike }: EdgeStep): number {
  const apart = (a: number, b: number) =>
    ramp(roundDiv(a * 256, Math.max(SPREAD_LEAST, b)), APART);
  const grain = times(
    ramp(alike, ALIKE),
    times(apart(inner, outer), apart(outer, inner)),
  );
  const flat = SPREAD.pattern + times(grain, SPREAD.grain - SPREAD.pattern);
  return times(
    ramp(Math.max(outer, roundDiv(inner * 2, 3)), [flat, 2 * flat]),
    ramp(Math.max(...step.map(Math.abs)), STEP),
  );
}

/** Twice the jump over the middle of the 2 × 2 cells a coarser cell stands for (its corner (x, y)), across and down, in channel `c`. */
function twiceWithin(
  across: Grid,
  down: Grid,
  [width, height]: [number, number],
  x: number,
  y: number,
  c: number,
): [number, number] {
  const at = (y * width + x) * 4 + c;
  const right = x + 1 < width;
  const below = y + 1 < height;
  const first = right ? signedAt(across, at) : 0;
  const second = below ? signedAt(down, at) : 0;
  return [
    right && below ? first + signedAt(across, at + width * 4) : 2 * first,
    right && below ? second + signedAt(down, at + 4) : 2 * second,
  ];
}

/** Cell (x, y)'s channels not known, each the mean of what its neighbours say: theirs, and the jump between. */
function sweep(
  { surface, across, down }: IO,
  { width, height }: U,
  x: number,
  y: number,
) {
  const at = (y * width + x) * 4;
  const row = width * 4;
  for (let c = 0; c < 3; c++) {
    if ((surface.data[at + 3] >>> c) & 1) continue;
    const i = at + c;
    let sum = 0;
    let count = 0;
    if (x > 0) {
      sum += signedAt(surface, i - 4) + signedAt(across, i - 4);
      count++;
    }
    if (x + 1 < width) {
      sum += signedAt(surface, i + 4) - signedAt(across, i);
      count++;
    }
    if (y > 0) {
      sum += signedAt(surface, i - row) + signedAt(down, i - row);
      count++;
    }
    if (y + 1 < height) {
      sum += signedAt(surface, i + row) - signedAt(down, i);
      count++;
    }
    if (count) surface.data[i] = roundDiv(sum, count);
  }
}

/**
 * The kernels, as `render/gpu/fill-match.ts` writes each in WGSL. Lists
 * hold two words a cell (`holes`: a bit a pixel) or four signed numbers: a
 * surface's three channels and, in the fourth, a bit for each that is
 * known; a jump's three.
 */
export const MATCH_KERNELS = {
  /** Where the fill is, a bit a pixel; nowhere when it had nothing to copy from (`found`) and is smooth already. */
  holes: {
    uniforms: ['cellsW', 'cellsH'],
    reads: ['marks', 'found'],
    writes: ['holes'],
    thread: (x, y, { marks, found, holes }, u) => {
      if (x >= u.cellsW || y >= u.cellsH || found.data[0] === 0) return;
      for (let dy = 0; dy < CELL; dy++) {
        for (let dx = 0; dx < CELL; dx++) {
          const px = x * CELL + dx;
          const py = y * CELL + dy;
          if (px >= marks.width || py >= marks.height) continue;
          if (marks.data[py * marks.width + px] & HOLE) {
            markFilled(holes.data as Uint32Array, u.cellsW, px, py);
          }
        }
      }
    },
  },
  /** A small cell's mean color on each side, the fill's (`inner`) and the picture's (`outer`), and of how many pixels (its alpha, in fixed point). */
  means: {
    uniforms: ['cellsW'],
    reads: ['base', 'holes'],
    writes: ['inner', 'outer'],
    thread: (x, y, { base, holes, inner, outer }, u) => {
      if (x >= inner.width || y >= inner.height) return;
      const word =
        holes.data[((y >> 1) * u.cellsW + (x >> 1)) * 2 + (y & 1)] >>>
        ((x & 1) * SMALL);
      const sums = [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ];
      for (let dy = 0; dy < SMALL; dy++) {
        for (let dx = 0; dx < SMALL; dx++) {
          const px = x * SMALL + dx;
          const py = y * SMALL + dy;
          if (px >= base.width || py >= base.height) continue;
          const p = (py * base.width + px) * 4;
          const filled = (word >>> (dy * CELL + dx)) & 1;
          if (!filled && base.data[p + 3] < SHOWN_ALPHA) continue;
          const sum = sums[filled];
          for (let c = 0; c < 3; c++) sum[c] += fixedAt(base, p + c);
          sum[3]++;
        }
      }
      for (const [side, grid] of [outer, inner].entries()) {
        const [r, g, b, n] = sums[side];
        storeFixed(
          grid,
          y * grid.width + x,
          n
            ? [roundDiv(r, n), roundDiv(g, n), roundDiv(b, n), n]
            : [0, 0, 0, 0],
        );
      }
    },
  },
  /**
   * A cell's mean color on each side: the picture's with how many pixels
   * (`outside`); the fill's with how smooth it is (`inside`): its small
   * cells' mean step to the next, right and below, the greatest channel's;
   * none with too little of the fill.
   */
  cells: {
    uniforms: ['cellsW', 'cellsH'],
    reads: ['inner', 'outer'],
    writes: ['inside', 'outside'],
    thread: (x, y, { inner, outer, inside, outside }, u) => {
      if (x >= u.cellsW || y >= u.cellsH) return;
      const { width, height } = inner;
      const o = (y * u.cellsW + x) * 4;
      for (const [from, to] of [
        [inner, inside],
        [outer, outside],
      ]) {
        const sums = [0, 0, 0];
        let n = 0;
        let steps = 0;
        let pairs = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const sx = x * 2 + dx;
            const sy = y * 2 + dy;
            if (sx >= width || sy >= height) continue;
            const s = (sy * width + sx) * 4;
            const count = fixedAt(from, s + 3);
            n += count;
            for (let c = 0; c < 3; c++) sums[c] += fixedAt(from, s + c) * count;
            if (from === outer || count < SMALL_LEAST) continue;
            for (const next of [
              sx + 1 < width ? s + 4 : -1,
              sy + 1 < height ? s + width * 4 : -1,
            ]) {
              if (next < 0 || fixedAt(from, next + 3) < SMALL_LEAST) continue;
              let most = 0;
              for (let c = 0; c < 3; c++) {
                most = Math.max(
                  most,
                  Math.abs(fixedAt(from, s + c) - fixedAt(from, next + c)),
                );
              }
              steps += most;
              pairs++;
            }
          }
        }
        for (let c = 0; c < 3; c++) {
          to.data[o + c] = n ? roundDiv(sums[c], n) : 0;
        }
        to.data[o + 3] =
          from === outer
            ? n
            : n >= OWN_LEAST && pairs
              ? ramp(roundDiv(steps, pairs), SMOOTH)
              : 0;
      }
    },
  },
  /** What to add at the fill's edge, as far as it is believed: the cells of it the picture touches; the rest unknown. Notes that there is any (`measured`). */
  edges: {
    uniforms: ['cellsW', 'cellsH'],
    reads: ['inner', 'outer', 'holes', 'outside'],
    writes: ['surface', 'measured'],
    thread: (x, y, { inner, outer, holes, outside, surface, measured }, u) => {
      if (x >= u.cellsW || y >= u.cellsH) return;
      const c = y * u.cellsW + x;
      if (filledIn(holes, c) < EDGE_LEAST) return;
      let touched = false;
      for (const [dx, dy] of [
        [0, 0],
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 0 || ny < 0 || nx >= u.cellsW || ny >= u.cellsH) continue;
        if (outside.data[(ny * u.cellsW + nx) * 4 + 3] >= EDGE_LEAST) {
          touched = true;
        }
      }
      if (!touched) return;
      const found = stepAt(outer, inner, x, y);
      if (!found) return;
      const weight = belief(found);
      for (let i = 0; i < 3; i++) {
        surface.data[c * 4 + i] = weight ? times(found.step[i], weight) : 0;
      }
      surface.data[c * 4 + 3] = ALL_KNOWN;
      measured.data[0] = 1;
    },
  },
  /** The picture's own slopes near the fill: the size of the step to the next whole cell of it, right (the first channel) and below (the second), the greatest color's. Notes which there are any of (`measured`). */
  slopes: {
    uniforms: ['cellsW', 'cellsH'],
    reads: ['holes', 'outside'],
    writes: ['surface', 'measured'],
    thread: (x, y, { holes, outside, surface, measured }, u) => {
      if (x >= u.cellsW || y >= u.cellsH) return;
      const c = y * u.cellsW + x;
      if (outside.data[c * 4 + 3] < PICTURE_LEAST) return;
      let near = false;
      for (let dy = -NEAR; dy <= NEAR; dy++) {
        for (let dx = -NEAR; dx <= NEAR; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= u.cellsW || ny >= u.cellsH) continue;
          if (filledIn(holes, ny * u.cellsW + nx) >= OWN_LEAST) near = true;
        }
      }
      if (!near) return;
      let known = 0;
      for (const [i, next] of [
        x + 1 < u.cellsW ? c + 1 : -1,
        y + 1 < u.cellsH ? c + u.cellsW : -1,
      ].entries()) {
        if (next < 0 || outside.data[next * 4 + 3] < PICTURE_LEAST) continue;
        let most = 0;
        for (let k = 0; k < 3; k++) {
          most = Math.max(
            most,
            Math.abs(
              signedAt(outside, next * 4 + k) - signedAt(outside, c * 4 + k),
            ),
          );
        }
        surface.data[c * 4 + i] = most;
        measured.data[1 + i] = 1;
        known |= 1 << i;
      }
      surface.data[c * 4 + 3] = known;
    },
  },
  /** The jumps the surface makes to the next cell, right and below: back by what two smooth cells of the fill step past the picture's own slope. None without a picture to measure at its edge, or a slope of it that way. */
  jumps: {
    uniforms: ['cellsW', 'cellsH'],
    reads: ['inside', 'slopes', 'measured'],
    writes: ['across', 'down'],
    thread: (x, y, { inside, slopes, measured, across, down }, u) => {
      if (x >= u.cellsW || y >= u.cellsH || !measured.data[0]) return;
      const c = (y * u.cellsW + x) * 4;
      for (const [i, next, to] of [
        [0, x + 1 < u.cellsW ? c + 4 : -1, across],
        [1, y + 1 < u.cellsH ? c + u.cellsW * 4 : -1, down],
      ] as [number, number, Grid][]) {
        if (next < 0 || !measured.data[1 + i]) continue;
        const smooth = Math.min(inside.data[c + 3], inside.data[next + 3]);
        if (!smooth) continue;
        const steps = [0, 1, 2].map(
          (k) => signedAt(inside, next + k) - signedAt(inside, c + k),
        );
        const weight = times(
          smooth,
          ramp(Math.max(...steps.map(Math.abs)), STEP),
        );
        if (!weight) continue;
        const slope = signedAt(slopes, c + i);
        for (let k = 0; k < 3; k++) {
          const past = times(Math.max(0, Math.abs(steps[k]) - slope), weight);
          to.data[c + k] = steps[k] > 0 ? -past : past;
        }
      }
    },
  },
  /** A surface half the size: a cell the mean of the known of the four it stands for, each less where it lies in the jumps between them; and the jumps between the coarser cells' middles. */
  coarsen: {
    uniforms: ['fineW', 'fineH', 'width', 'height'],
    reads: ['fine', 'fineAcross', 'fineDown'],
    writes: ['surface', 'across', 'down'],
    thread: (
      x,
      y,
      { fine, fineAcross, fineDown, surface, across, down },
      u,
    ) => {
      if (x >= u.width || y >= u.height) return;
      const o = (y * u.width + x) * 4;
      const size: [number, number] = [u.fineW, u.fineH];
      const jumps = (cx: number, cy: number, c: number) =>
        twiceWithin(fineAcross, fineDown, size, cx * 2, cy * 2, c);
      let known = 0;
      for (let c = 0; c < 3; c++) {
        const [right, below] = jumps(x, y, c);
        let sum = 0;
        let count = 0;
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const [fx, fy] = [x * 2 + dx, y * 2 + dy];
            if (fx >= u.fineW || fy >= u.fineH) continue;
            const f = (fy * u.fineW + fx) * 4;
            if (((fine.data[f + 3] >>> c) & 1) === 0) continue;
            sum +=
              4 * signedAt(fine, f + c) -
              (2 * dx - 1) * right -
              (2 * dy - 1) * below;
            count++;
          }
        }
        if (count) known |= 1 << c;
        surface.data[o + c] = count ? roundDiv(sum, 4 * count) : 0;
        // To the next coarser cell: half of each one's own, and the link between.
        const between = (grid: Grid, first: number, second: number) =>
          second < 0
            ? 4 * signedAt(grid, first + c)
            : 2 * (signedAt(grid, first + c) + signedAt(grid, second + c));
        const corner = (y * 2 * u.fineW + x * 2) * 4;
        const row = u.fineW * 4;
        across.data[o + c] =
          x + 1 < u.width
            ? roundDiv(
                right +
                  between(
                    fineAcross,
                    corner + 4,
                    y * 2 + 1 < u.fineH ? corner + row + 4 : -1,
                  ) +
                  jumps(x + 1, y, c)[0],
                4,
              )
            : 0;
        down.data[o + c] =
          y + 1 < u.height
            ? roundDiv(
                below +
                  between(
                    fineDown,
                    corner + row,
                    x * 2 + 1 < u.fineW ? corner + row + 4 : -1,
                  ) +
                  jumps(x, y + 1, c)[1],
                4,
              )
            : 0;
      }
      surface.data[o + 3] = known;
    },
  },
  /** One thread: the coarsest surface (at most `SMALLEST` a side) settled by sweeping alone. */
  settle: {
    uniforms: ['width', 'height'],
    reads: ['across', 'down'],
    writes: ['surface'],
    thread: (x, y, io, u) => {
      if (x > 0 || y > 0) return;
      for (let half = 0; half < 2 * SMALLEST_SWEEPS; half++) {
        for (let cy = 0; cy < u.height; cy++) {
          for (let cx = (cy + half) & 1; cx < u.width; cx += 2) {
            sweep(io, u, cx, cy);
          }
        }
      }
    },
  },
  /** Where a finer surface is not known, its start: the coarser cell's, moved by where it lies in the jumps there. */
  refine: {
    uniforms: ['fineW', 'fineH', 'width'],
    reads: ['surface', 'fineAcross', 'fineDown'],
    writes: ['fine'],
    thread: (x, y, { surface, fineAcross, fineDown, fine }, u) => {
      if (x >= u.fineW || y >= u.fineH) return;
      const o = (y * u.fineW + x) * 4;
      const from = ((y >> 1) * u.width + (x >> 1)) * 4;
      for (let c = 0; c < 3; c++) {
        if ((fine.data[o + 3] >>> c) & 1) continue;
        const [right, below] = twiceWithin(
          fineAcross,
          fineDown,
          [u.fineW, u.fineH],
          x & ~1,
          y & ~1,
          c,
        );
        fine.data[o + c] =
          signedAt(surface, from + c) +
          roundDiv((2 * (x & 1) - 1) * right + (2 * (y & 1) - 1) * below, 4);
      }
    },
  },
  /** Half a sweep: every other cell (`half`, as a chessboard's) not known the mean of what its neighbours say. */
  relax: {
    uniforms: ['width', 'height', 'half'],
    reads: ['across', 'down'],
    writes: ['surface'],
    thread: (tx, y, io, u) => {
      const x = 2 * tx + ((y + u.half) & 1);
      if (x < u.width && y < u.height) sweep(io, u, x, y);
    },
  },
  /** A box of the picture (into `part`) with the surface added where it was filled, each pixel between the four nearest cells. */
  lay: {
    uniforms: ['boxX', 'boxY', 'boxW', 'boxH', 'cellsW', 'cellsH'],
    reads: ['base', 'holes', 'surface'],
    writes: ['part'],
    thread: (tx, ty, { base, holes, surface, part }, u) => {
      if (tx >= u.boxW || ty >= u.boxH) return;
      const x = tx + u.boxX;
      const y = ty + u.boxY;
      const o = ty * part.width + tx;
      const p = y * base.width + x;
      const word =
        holes.data[((y >> 3) * u.cellsW + (x >> 3)) * 2 + ((y >> 2) & 1)];
      if (((word >>> ((y & 3) * CELL + (x & 7))) & 1) === 0) {
        storeAsIs(part, o, base, p);
        return;
      }
      // From the first cell's middle, in 1/16 cells.
      const fx = Math.min((u.cellsW - 1) * 16, Math.max(0, 2 * x - 7));
      const fy = Math.min((u.cellsH - 1) * 16, Math.max(0, 2 * y - 7));
      const [x0, y0] = [fx >> 4, fy >> 4];
      const x1 = Math.min(u.cellsW - 1, x0 + 1);
      const y1 = Math.min(u.cellsH - 1, y0 + 1);
      const [wx, wy] = [fx & 15, fy & 15];
      const between = (row: number, c: number) =>
        signedAt(surface, (row * u.cellsW + x0) * 4 + c) * (16 - wx) +
        signedAt(surface, (row * u.cellsW + x1) * 4 + c) * wx;
      storeFixed(
        part,
        o,
        [0, 1, 2, 3].map((c) =>
          c === 3
            ? fixedAt(base, p * 4 + 3)
            : fixedAt(base, p * 4 + c) +
              ((between(y0, c) * (16 - wy) + between(y1, c) * wy + 128) >> 8),
        ),
      );
    },
  },
} satisfies Record<string, KernelSpec>;

/** A level of the surface: its cells, its own numbers (below the first) and the jumps between them. */
type SurfaceLevel<G> = {
  width: number;
  height: number;
  surface: G | null;
  across: G;
  down: G;
};

/** Solves `surface` (the first level's) over the levels' jumps, coarse to fine, `sweeps` a level. */
export function solveSurface<G>(
  runner: Runner<G>,
  levels: SurfaceLevel<G>[],
  surface: G,
  sweeps: number,
) {
  const at = (i: number) => (i ? (levels[i].surface as G) : surface);
  for (let i = 1; i < levels.length; i++) {
    const fine = levels[i - 1];
    const { width, height, across, down } = levels[i];
    runner.run(
      'coarsen',
      [width, height],
      {
        fine: at(i - 1),
        fineAcross: fine.across,
        fineDown: fine.down,
        surface: at(i),
        across,
        down,
      },
      { fineW: fine.width, fineH: fine.height, width, height },
    );
  }
  const last = levels.length - 1;
  const { width, height, across, down } = levels[last];
  runner.run(
    'settle',
    [1, 1],
    { across, down, surface: at(last) },
    { width, height },
  );
  for (let i = last - 1; i >= 0; i--) {
    const { width, height, across, down } = levels[i];
    runner.run(
      'refine',
      [width, height],
      { surface: at(i + 1), fineAcross: across, fineDown: down, fine: at(i) },
      { fineW: width, fineH: height, width: levels[i + 1].width },
    );
    for (let half = 0; half < 2 * sweeps; half++) {
      runner.run(
        'relax',
        [Math.ceil(width / 2), height],
        { across, down, surface: at(i) },
        { width, height, half: half & 1 },
      );
    }
  }
}

/** The levels a `width` × `height` surface is solved on, no jumps in them yet. */
export function surfaceLevels<G>(
  runner: Runner<G>,
  width: number,
  height: number,
): SurfaceLevel<G>[] {
  const levels: SurfaceLevel<G>[] = [];
  for (let [w, h] = [width, height]; ; ) {
    const list = () => runner.list(w * h * 4);
    levels.push({
      width: w,
      height: h,
      surface: levels.length ? list() : null,
      across: list(),
      down: list(),
    });
    if (w <= SMALLEST && h <= SMALLEST) return levels;
    [w, h] = [Math.ceil(w / 2), Math.ceil(h / 2)];
  }
}

/**
 * The surface to add to the picture `base` (`width` × `height`), filled
 * where `holes` say: a list, the caller's to let go.
 */
export function surfaceOf<G>(
  runner: Runner<G>,
  base: G,
  width: number,
  height: number,
  holes: G,
): G {
  const size = cellsOf(width, height);
  const { cellsW, cellsH } = size;
  const cells: [number, number] = [cellsW, cellsH];
  const small: [number, number] = [
    Math.ceil(width / SMALL),
    Math.ceil(height / SMALL),
  ];
  const list = () => runner.list(cellsW * cellsH * 4);
  const inner = runner.picture(...small);
  const outer = runner.picture(...small);
  const [inside, outside, surface] = [list(), list(), list()];
  const measured = runner.list(3);
  runner.run('means', small, { base, holes, inner, outer }, { cellsW });
  runner.run('cells', cells, { inner, outer, inside, outside }, size);
  runner.run(
    'edges',
    cells,
    { inner, outer, holes, outside, surface, measured },
    size,
  );
  runner.free(inner);
  runner.free(outer);
  runner.flush();
  const slopes = list();
  const levels = surfaceLevels(runner, cellsW, cellsH);
  runner.run(
    'slopes',
    cells,
    { holes, outside, surface: slopes, measured },
    size,
  );
  solveSurface(runner, levels, slopes, SLOPE_SWEEPS);
  const { across, down } = levels[0];
  runner.run('jumps', cells, { inside, slopes, measured, across, down }, size);
  solveSurface(runner, levels, surface, SWEEPS);
  for (const grid of [inside, outside, slopes, measured]) runner.free(grid);
  for (const level of levels) {
    for (const grid of [level.surface, level.across, level.down]) {
      if (grid) runner.free(grid);
    }
  }
  runner.flush();
  return surface;
}

/** `box` of the picture `base` with `surface` added where it was filled, laid back into it; the box, the caller's to let go. */
export function laidOn<G>(
  runner: Runner<G>,
  base: G,
  width: number,
  height: number,
  holes: G,
  surface: G,
  box: PixelBox,
): G {
  const part = runner.picture(box.width, box.height);
  runner.run(
    'lay',
    [box.width, box.height],
    { base, holes, surface, part },
    {
      boxX: box.x,
      boxY: box.y,
      boxW: box.width,
      boxH: box.height,
      ...cellsOf(width, height),
    },
  );
  runner.copy(part, base, box.x, box.y);
  return part;
}

/** Rows of a `width`-wide picture the surface is laid on at a time: as many as `most` pixels hold. */
const rowsAtOnce = (width: number, most: number) =>
  Math.max(1, Math.floor(most / width));

/**
 * Brings what was filled of the picture `base` (`holes`, `markFilled`'s
 * bits) to what is round it, where it lies, laying the surface on at most
 * `most` pixels at a time.
 */
export function matchFilled<G>(
  runner: Runner<G>,
  base: G,
  width: number,
  height: number,
  holes: G,
  most: number,
) {
  const surface = surfaceOf(runner, base, width, height, holes);
  const rows = rowsAtOnce(width, most);
  for (let y = 0; y < height; y += rows) {
    const box = { x: 0, y, width, height: Math.min(rows, height - y) };
    runner.free(laidOn(runner, base, width, height, holes, surface, box));
    runner.flush();
  }
  runner.free(surface);
}

/** The most bytes `matchFilled` holds beside the picture (RGBA floats laid on `most` pixels at a time). */
export const matchBytes = (width: number, height: number, most: number) =>
  Math.ceil(
    Math.max(
      MEASURED_BYTES * width * height,
      SOLVED_BYTES * width * height +
        16 * width * Math.min(height, rowsAtOnce(width, most)),
    ),
  );
