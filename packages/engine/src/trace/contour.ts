/*
 * The outlines of how much of each pixel is in something (0–1): closed
 * lines where it is a half, found between the pixels' middles, so an edge
 * lies where the faint pixels along it say, finer than a pixel. Pure.
 */

/** A closed line: x, y after one another, in pixels; what is in lies on its left. */
export type Loop = Float64Array;

const HALF = 0.5;

/** Going up, right, down and left through a cell of four samples. */
const [UP, RIGHT, DOWN] = [0, 1, 2];

/**
 * The outlines of `data`, `width` pixels a row, each closed. What is in at
 * the picture's edge ends there exactly.
 */
export function contours(
  data: Float32Array,
  width: number,
  height: number,
): Loop[] {
  // The samples with the edge's once more round them and nothing round
  // those: what is in to the edge has its line a pixel out, set back on it.
  const w = width + 4;
  const h = height + 4;
  const held = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    const from = Math.min(height - 1, Math.max(0, y - 2)) * width;
    held.set(data.subarray(from, from + width), y * w + 2);
    held[y * w + 1] = data[from];
    held[y * w + w - 2] = data[from + width - 1];
  }
  const loops: Loop[] = [];
  /** Where a line has gone up between a sample that is in and the one right of it. */
  const seen = new Uint8Array(w * h);
  const line: number[] = [];

  /** The place between samples `a` (in) and `b` (out), `a` at x, y and `b` one on by dx, dy. */
  const cross = (a: number, b: number, dx: number, dy: number) => {
    const t = (held[a] - HALF) / (held[a] - held[b]);
    // A sample is its pixel's middle.
    const x = (a % w) + dx * t - 1.5;
    const y = Math.floor(a / w) + dy * t - 1.5;
    line.push(
      Math.min(width, Math.max(0, x)),
      Math.min(height, Math.max(0, y)),
    );
  };

  const follow = (start: number) => {
    line.length = 0;
    /** The cell's sample at its top left, and the way the line goes into it. */
    let cell = start - w;
    let way = UP;
    do {
      const tl = cell;
      const tr = cell + 1;
      const bl = cell + w;
      const br = cell + w + 1;
      // On its way in: left of it in, right of it out; ahead, two more.
      let leftOn: number;
      let rightOn: number;
      if (way === UP) {
        seen[bl] = 1;
        cross(bl, br, 1, 0);
        [leftOn, rightOn] = [tl, tr];
      } else if (way === RIGHT) {
        cross(tl, bl, 0, 1);
        [leftOn, rightOn] = [tr, br];
      } else if (way === DOWN) {
        cross(tr, tl, -1, 0);
        [leftOn, rightOn] = [br, bl];
      } else {
        cross(br, tr, 0, -1);
        [leftOn, rightOn] = [bl, tl];
      }
      const left = held[leftOn] >= HALF;
      const right = held[rightOn] >= HALF;
      // Two across from each other in: one when the middle between is in.
      const turns = left
        ? right
          ? 1
          : 0
        : right && (held[tl] + held[tr] + held[bl] + held[br]) / 4 >= HALF
          ? 1
          : -1;
      way = (way + turns + 4) % 4;
      cell += way === UP ? -w : way === DOWN ? w : way === RIGHT ? 1 : -1;
    } while (!(way === UP && cell + w === start));
    return Float64Array.from(line);
  };

  for (let y = 1; y < h - 1; y++) {
    for (let at = y * w + 1; at < y * w + w - 1; at++) {
      if (held[at] >= HALF && held[at + 1] < HALF && !seen[at]) {
        loops.push(follow(at));
      }
    }
  }
  return loops;
}

/** Twice the area a line goes round, less than nothing round what is in the other way. */
export function areaOf(loop: ArrayLike<number>): number {
  let sum = 0;
  const n = loop.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    sum += loop[i] * loop[j + 1] - loop[j] * loop[i + 1];
  }
  return sum / 2;
}
