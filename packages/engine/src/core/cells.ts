/*
 * A picture cut into cells (squares of `CELL` px), for work that only
 * little of it asks for (the colors along a mask's edge): the cells that
 * hold a pixel asked for, and for blurs read at those alone, the parts of
 * each line that need working out. Pure.
 */

/** A cell's side in pixels: the lines one workgroup of a blur takes. */
export const CELL = 64;

/** A picture's cells, row by row: 1 where asked for. */
export type Cells = {
  /** Cells across the picture, and down it. */
  across: number;
  down: number;
  asked: Uint8Array;
};

/** The cells of a `width` × `height` picture, none asked for. */
export function noCells(width: number, height: number): Cells {
  const [across, down] = [Math.ceil(width / CELL), Math.ceil(height / CELL)];
  return { across, down, asked: new Uint8Array(across * down) };
}

/** A box blur's part of one row (or column) of cells: its first line, and where along the lines it starts and ends. */
export type Run = [line: number, start: number, end: number];

/** One box blur, `radius` pixels round along rows or columns, worked out in its `runs` alone. */
export type RunBlur = { radius: number; horizontal: boolean; runs: Run[] };

/**
 * The runs one box blur works out for the cells `asked`, along lines of
 * `length` pixels, and the cells of its input they read. A gap is run
 * through where starting anew past it costs more (a start sums a whole
 * window; a step reads two pixels and writes one). No run is longer than
 * `piece`, so that many go at once.
 */
function runsFor(
  { across, down, asked }: Cells,
  length: number,
  { radius, horizontal }: Omit<RunBlur, 'runs'>,
  piece: number,
): { runs: Run[]; reads: Cells } {
  const reads: Cells = { across, down, asked: new Uint8Array(asked.length) };
  const runs: Run[] = [];
  const [bands, along] = horizontal ? [down, across] : [across, down];
  const at = (band: number, k: number) =>
    horizontal ? band * across + k : k * across + band;
  const gap = Math.floor((radius * 2) / (3 * CELL));
  for (let band = 0; band < bands; band++) {
    for (let k = 0; k < along; k++) {
      if (!asked[at(band, k)]) continue;
      const start = k * CELL;
      for (let next = k + 1; next < along && next <= k + 1 + gap; next++) {
        if (asked[at(band, next)]) k = next;
      }
      const end = Math.min((k + 1) * CELL, length);
      for (let from = start; from < end; from += piece) {
        runs.push([band * CELL, from, Math.min(end, from + piece)]);
      }
      const first = Math.floor(Math.max(0, start - radius) / CELL);
      const last = Math.floor((Math.min(length, end + radius) - 1) / CELL);
      for (let cell = first; cell <= last; cell++) {
        reads.asked[at(band, cell)] = 1;
      }
    }
  }
  return { runs, reads };
}

/**
 * Box blurs one after another (`radii`, each along rows then columns) of
 * a `width` × `height` picture, each worked out only where the next reads
 * it and the last where `asked`; and the cells of the picture itself the
 * first reads. `pieceOf` gives a run's length at most.
 */
export function blurPlan(
  asked: Cells,
  width: number,
  height: number,
  radii: readonly number[],
  pieceOf: (length: number, radius: number) => number,
): { blurs: RunBlur[]; reads: Cells } {
  const blurs: RunBlur[] = [];
  let reads = asked;
  for (const radius of [...radii].reverse()) {
    for (const horizontal of [false, true]) {
      const blur = { radius, horizontal };
      const length = horizontal ? width : height;
      const each = runsFor(reads, length, blur, pieceOf(length, radius));
      blurs.unshift({ ...blur, runs: each.runs });
      reads = each.reads;
    }
  }
  return { blurs, reads };
}
