import { boxBlur } from '../core/pixels/box-blur';

/*
 * Where the shots of a panorama meet: along places where they show the
 * same, round whoever moved between them. Each cell of a small grid gets
 * one shot. Cells far inside one shot are its own; the rest are taken from
 * those outward, the cells where the shots differ most first, so what
 * moved goes whole to the shot that reaches it first and the shots come to
 * meet where they differ least (a watershed of their difference, turned
 * over; Gracias et al., 2006). Where they show the same all over they meet
 * halfway. Pure.
 */

type Grid = { gw: number; gh: number };

/** Differences under this (of 255) are noise and light evened out: none. */
const NOISE = 8;
/** A cell this many times further inside one shot than any other is that shot's from the start. */
const OWN = 4;
const LEVELS = 256;

/** Broad light may differ by this much (a lens darker at its corners, a cloud) before it is something that moved. */
const LIGHT = 48;

/**
 * How much the shots over each cell differ there (0–255): the most any
 * color of two of them does, their gains evened, spread a cell round.
 * What they show in detail (over `soft`, each without it) counts in full,
 * their broad light only where it is far apart: a seam blends that away.
 */
export function differences(
  { gw, gh }: Grid,
  reach: Float32Array[],
  colors: Float32Array[],
  soft: Float32Array[],
  gains: number[],
): Uint8Array {
  const found = new Float32Array(gw * gh);
  for (let p = 0; p < found.length; p++) {
    let most = 0;
    for (let c = 0; c < 3; c++) {
      let low = Number.POSITIVE_INFINITY;
      let high = Number.NEGATIVE_INFINITY;
      let dark = Number.POSITIVE_INFINITY;
      let light = Number.NEGATIVE_INFINITY;
      for (let k = 0; k < reach.length; k++) {
        if (!(reach[k][p] > 0)) continue;
        const broad = soft[k][p * 3 + c] * gains[k];
        const fine = colors[k][p * 3 + c] * gains[k] - broad;
        if (fine < low) low = fine;
        if (fine > high) high = fine;
        if (broad < dark) dark = broad;
        if (broad > light) light = broad;
      }
      const apart = high - low + Math.max(0, light - dark - LIGHT);
      if (apart > most) most = apart;
    }
    found[p] = most;
  }
  // Alone, an edge a hair out of line differs in one thin line: a mean
  // keeps those small beside something that moved.
  boxBlur(found, gw, gh, 1, 1);
  const out = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let v = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const row = Math.max(0, Math.min(gh - 1, y + dy)) * gw;
        for (let dx = -1; dx <= 1; dx++) {
          v = Math.max(v, found[row + Math.max(0, Math.min(gw - 1, x + dx))]);
        }
      }
      out[y * gw + x] = Math.min(255, Math.max(0, v - NOISE));
    }
  }
  return out;
}

/** Which shot each cell is taken from (its place in `reach`); -1 where none is. */
export function seamLabels(
  grid: Grid,
  reach: Float32Array[],
  different: Uint8Array,
): Int16Array {
  const { gw, gh } = grid;
  const count = gw * gh;
  const labels = new Int16Array(count).fill(-1);
  const inside = new Int16Array(count).fill(-1);
  const queues: number[][] = Array.from({ length: LEVELS }, () => []);
  const heads = new Int32Array(LEVELS);
  const seeds: number[] = [];
  for (let p = 0; p < count; p++) {
    let best = -1;
    let first = 0;
    let second = 0;
    for (let k = 0; k < reach.length; k++) {
      const r = reach[k][p];
      if (r > first) {
        second = first;
        first = r;
        best = k;
      } else if (r > second) second = r;
    }
    inside[p] = best;
    if (best >= 0 && first > second * OWN) {
      labels[p] = best;
      seeds.push(p);
    }
  }
  let top = -1;
  const push = (p: number, from: number) => {
    // From the shot beside it, where that one reaches; else its own best.
    const label = reach[from][p] > 0 ? from : inside[p];
    const level = different[p];
    queues[level].push(p, label);
    if (level > top) top = level;
  };
  const around = (p: number, label: number) => {
    const x = p % gw;
    if (x > 0 && labels[p - 1] < 0 && inside[p - 1] >= 0) push(p - 1, label);
    if (x < gw - 1 && labels[p + 1] < 0 && inside[p + 1] >= 0)
      push(p + 1, label);
    if (p >= gw && labels[p - gw] < 0 && inside[p - gw] >= 0)
      push(p - gw, label);
    if (p < count - gw && labels[p + gw] < 0 && inside[p + gw] >= 0)
      push(p + gw, label);
  };
  for (const p of seeds) around(p, labels[p]);
  while (top >= 0) {
    const queue = queues[top];
    if (heads[top] >= queue.length) {
      queues[top] = [];
      heads[top] = 0;
      top--;
      continue;
    }
    const p = queue[heads[top]++];
    const label = queue[heads[top]++];
    if (labels[p] >= 0) continue;
    labels[p] = label;
    around(p, label);
  }
  // Shots wholly within others have no cells of their own to start from.
  for (let p = 0; p < count; p++) if (labels[p] < 0) labels[p] = inside[p];
  return withoutSpecks(grid, labels, reach);
}

/** Specks of one shot within another go to what is round them: under this share of the grid. */
const SPECK = 0.0004;

function withoutSpecks(
  { gw, gh }: Grid,
  labels: Int16Array,
  reach: Float32Array[],
): Int16Array {
  const seen = new Uint8Array(labels.length);
  const least = Math.max(4, labels.length * SPECK);
  for (let start = 0; start < labels.length; start++) {
    if (seen[start] || labels[start] < 0) continue;
    const label = labels[start];
    const cells = [start];
    seen[start] = 1;
    const beside = new Map<number, number>();
    for (let head = 0; head < cells.length; head++) {
      const p = cells[head];
      const x = p % gw;
      const near = [
        x > 0 ? p - 1 : -1,
        x < gw - 1 ? p + 1 : -1,
        p >= gw ? p - gw : -1,
        p < gw * (gh - 1) ? p + gw : -1,
      ];
      for (const q of near) {
        if (q < 0) continue;
        if (labels[q] === label) {
          if (!seen[q]) {
            seen[q] = 1;
            cells.push(q);
          }
        } else if (labels[q] >= 0) {
          beside.set(labels[q], (beside.get(labels[q]) ?? 0) + 1);
        }
      }
    }
    if (cells.length >= least) continue;
    const [to] = [...beside].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (to === undefined) continue;
    if (cells.every((p) => reach[to][p] > 0)) {
      for (const p of cells) labels[p] = to;
    }
  }
  return labels;
}
