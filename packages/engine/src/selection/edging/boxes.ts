import { boxRadii } from '../../core/pixels/box-blur';

/*
 * A Gaussian-like blur of whole numbers (three box blurs, as
 * `core/pixels/box-blur.ts`), each mean rounded to one again: worked out from a
 * part, away from its cut edges it says the same as from the whole. Past
 * the grid's edges its last values go on.
 */

function along(
  from: Int32Array,
  to: Int32Array,
  lines: number,
  long: number,
  /** From one value of a line to the next, and from one line to the next. */
  step: number,
  next: number,
  radius: number,
) {
  const many = 2 * radius + 1;
  for (let line = 0; line < lines; line++) {
    const base = line * next;
    const last = base + (long - 1) * step;
    let sum = from[base] * (radius + 1);
    for (let i = 1; i <= radius; i++) {
      sum += from[Math.min(last, base + i * step)];
    }
    for (let i = 0, p = base; i < long; i++, p += step) {
      to[p] = Math.round(sum / many);
      sum +=
        from[Math.min(last, p + (radius + 1) * step)] -
        from[Math.max(base, p - radius * step)];
    }
  }
}

/** Blurs a grid in place, `sigma` cells. */
export function blurInts(
  data: Int32Array,
  width: number,
  height: number,
  sigma: number,
): void {
  const room = new Int32Array(data.length);
  for (const radius of boxRadii(sigma)) {
    if (radius < 1) continue;
    along(data, room, height, width, 1, width, radius);
    downward(room, data, width, height, radius);
  }
}

/** The same down the columns, a row at a time: the memory is read in its own order. */
function downward(
  from: Int32Array,
  to: Int32Array,
  width: number,
  height: number,
  radius: number,
) {
  const many = 2 * radius + 1;
  const sums = new Float64Array(width);
  const row = (y: number) => Math.min(height - 1, Math.max(0, y)) * width;
  for (let y = -radius; y <= radius; y++) {
    const at = row(y);
    for (let x = 0; x < width; x++) sums[x] += from[at + x];
  }
  for (let y = 0, p = 0; y < height; y++) {
    const add = row(y + radius + 1);
    const drop = row(y - radius);
    for (let x = 0; x < width; x++, p++) {
      to[p] = Math.round(sums[x] / many);
      sums[x] += from[add + x] - from[drop + x];
    }
  }
}

/** Cells past a blurred one that it reads. */
export const blurReach = (sigma: number) =>
  boxRadii(sigma).reduce((sum, radius) => sum + radius, 0);
