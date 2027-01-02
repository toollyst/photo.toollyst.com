import type { LevelPixels, Pixels } from './pixels';

/*
 * A hole filled by what is round it running on into it, as smooth as a
 * wall, paper or a sky is: each color the mean of those beside it (the
 * membrane, solved coarse to fine), and the grain round the hole over it.
 * Pure.
 */

/** Goes over a level this often: each starts from the coarser one's answer. */
const TURNS = 30;
/** How far round the hole its grain is taken from, in pixels. */
const NEAR = 6;

type Level = {
  width: number;
  height: number;
  color: Float32Array;
  open: Uint8Array;
};

/** Half as big: a cell is known where any pixel of it is, as the mean of those. */
function halved({ width, height, color, open }: Level): Level {
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const small: Level = {
    width: w,
    height: h,
    color: new Float32Array(w * h * 3),
    open: new Uint8Array(w * h),
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let count = 0;
      const to = y * w + x;
      for (let j = y * 2; j < Math.min(height, y * 2 + 2); j++)
        for (let i = x * 2; i < Math.min(width, x * 2 + 2); i++) {
          const from = j * width + i;
          if (open[from]) continue;
          count += 1;
          for (let c = 0; c < 3; c++)
            small.color[to * 3 + c] += color[from * 3 + c];
        }
      if (count) for (let c = 0; c < 3; c++) small.color[to * 3 + c] /= count;
      else small.open[to] = 1;
    }
  return small;
}

/** The open cells as the mean of those beside them, over and over, every other one at a time. */
function settle({ width, height, color, open }: Level) {
  const cells: [number[], number[]] = [[], []];
  for (let i = 0; i < open.length; i++)
    if (open[i]) cells[((i % width) + Math.floor(i / width)) % 2].push(i);
  // Pushed on past the mean, it is there in far fewer turns.
  const push = 1.7;
  for (let turn = 0; turn < TURNS; turn++)
    for (const half of cells)
      for (const i of half) {
        const x = i % width;
        const left = x ? i - 1 : i;
        const right = x < width - 1 ? i + 1 : i;
        const up = i >= width ? i - width : i;
        const down = i < width * (height - 1) ? i + width : i;
        for (let c = 0; c < 3; c++) {
          const mean =
            (color[left * 3 + c] +
              color[right * 3 + c] +
              color[up * 3 + c] +
              color[down * 3 + c]) /
            4;
          color[i * 3 + c] += (mean - color[i * 3 + c]) * push;
        }
      }
}

function solved(level: Level): Float32Array {
  const { width, height, color, open } = level;
  if (!open.includes(1)) return color;
  if (Math.min(width, height) > 2) {
    const small = halved(level);
    const from = solved(small);
    for (let i = 0; i < open.length; i++) {
      if (!open[i]) continue;
      const x = i % width;
      const at = (Math.floor(i / width) >> 1) * small.width + (x >> 1);
      for (let c = 0; c < 3; c++) color[i * 3 + c] = from[at * 3 + c];
    }
  }
  settle(level);
  return color;
}

/** Numbers that look like chance and are the same each time. */
function chance(seed: number) {
  let state = seed * 2654435761;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822519) + 1;
    return ((state ^ (state >>> 13)) >>> 0) / 4294967296;
  };
}

/** How far each pixel near the hole is off the mean of those beside it, all three colors at once: the grain round it. */
function grainRound(
  { data, width, height }: Pixels | LevelPixels,
  hole: Uint8Array,
) {
  const near = new Uint8Array(hole.length);
  for (let i = 0; i < hole.length; i++) {
    if (!hole[i]) continue;
    const x = i % width;
    const y = (i - x) / width;
    // The edge of the hole is enough: what is near it is near one of these.
    if (hole[i - 1] && hole[i + 1] && hole[i - width] && hole[i + width])
      continue;
    for (
      let j = Math.max(1, y - NEAR);
      j < Math.min(height - 1, y + NEAR + 1);
      j++
    )
      for (
        let k = Math.max(1, x - NEAR);
        k < Math.min(width - 1, x + NEAR + 1);
        k++
      )
        near[j * width + k] = 1;
  }
  const off: [number, number, number][] = [];
  for (let i = 0; i < near.length; i++) {
    const round = [i - 1, i + 1, i - width, i + width];
    if (!near[i] || hole[i] || round.some((at) => hole[at])) continue;
    off.push(
      [0, 1, 2].map(
        (c) =>
          // Off by its own chance and a quarter of each of four others'.
          (data[i * 4 + c] -
            round.reduce((sum, at) => sum + data[at * 4 + c], 0) / 4) /
          Math.sqrt(1.25),
      ) as [number, number, number],
    );
  }
  // The few that stand out are an edge or a line, no grain.
  const long = ([r, g, b]: readonly number[]) => r * r + g * g + b * b;
  return off
    .sort((a, b) => long(a) - long(b))
    .slice(0, Math.ceil(off.length * 0.95));
}

/** The picture with `hole` (1 a pixel) filled from its edges. */
export function smoothFill<T extends Pixels | LevelPixels>(
  picture: T,
  hole: Uint8Array,
  seed = 1,
): T {
  const { width, height } = picture;
  const data = picture.data.slice();
  const open = Uint8Array.from(hole, (each, i) =>
    each || picture.data[i * 4 + 3] < 128 ? 1 : 0,
  );
  if (!open.includes(0)) return { width, height, data } as T;
  const color = new Float32Array(hole.length * 3);
  for (let i = 0; i < hole.length; i++)
    if (!open[i])
      for (let c = 0; c < 3; c++) color[i * 3 + c] = data[i * 4 + c];
  solved({ width, height, color, open });
  const grain = grainRound(picture, hole);
  const next = chance(seed);
  for (let i = 0; i < hole.length; i++) {
    if (!hole[i]) continue;
    const off = grain.length
      ? grain[Math.floor(next() * grain.length)]
      : [0, 0, 0];
    for (let c = 0; c < 3; c++) data[i * 4 + c] = color[i * 3 + c] + off[c];
    data[i * 4 + 3] = 255;
  }
  return { width, height, data } as T;
}
