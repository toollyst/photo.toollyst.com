import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import { Cells, FULL, PER_CELL, SIDE } from '../edging/cells';
import type { NoiseTable } from '../edging/noise';
import { PixelBlocks } from '../edging/pixels';
import { finish, type ReadPixels, type Steps } from '../edging/plane';
import { ontoPicture } from './onto';
import { tilesOf } from './tiles';
import { narrowed, trimapOf, UNSURE } from './trimap';

/*
 * Hair, fur and veils found along a selection's edge by a model that says
 * how much of each pixel is in (a matting model). It is shown the whole
 * picture small first, for what is what; then larger, in squares, only
 * where that wasn't sure: closer up it knows a strand from a line of
 * the wall behind by what it said before. A large picture is looked at made
 * smaller, and what was said is put on its pixels by their colors
 * (`onto.ts`). On photos whose answer is known that is nearer than the
 * picture in squares alone, or made small alone, or looked at in its own
 * size (docs/build/items/A-06.md).
 */

/** The longer side of the whole picture as it is seen first. */
export const FIRST_SIDE = 640;
/** The longer side it is looked at closer in, about: larger, a square is a lock of hair with nothing round it to tell it by. */
const CLOSER_SIDE = 1800;
/** Cells round what the look before wasn't sure of that the next one looks at too. */
const ROUND = 3;
/** The first look's share of how long it all takes. */
const FIRST = 0.1;

/** How many pixels a side of a picture are one of the closer look: the cells it is seen in. */
export const cellOf = ({ width, height }: Size) =>
  Math.max(1, Math.round(Math.max(width, height) / CLOSER_SIDE));

/** What the model is asked: straight RGBA, and the trimap, of `size`. */
export type HairAsk = Size & {
  rgba: Uint8Array | Uint8ClampedArray;
  trimap: Uint8Array;
};

export type HairSources = {
  /** The picture made `size` large, read a box at a time. */
  picture: (size: Size) => ReadPixels;
  /** How much of each pixel is in, a byte each. */
  ask: (asked: HairAsk) => Promise<Uint8Array>;
  /** Told how far it is, 0–1, before each look at a square; throws to stop it. */
  at?: (done: number) => void;
  /** How much of the picture is only noise: what its colors say is not to be that. */
  noise?: () => Promise<NoiseTable | null>;
  /** Takes the steps of a long computation, with room between them for others. */
  take?: (steps: Steps<Uint8Array>) => Promise<Uint8Array>;
};

/** A mask made another size, each cell the mean of what it covers. */
export function madeSize(
  data: Uint8Array | Uint8ClampedArray,
  from: Size,
  to: Size,
): Uint8Array {
  if (from.width === to.width && from.height === to.height) {
    return new Uint8Array(data);
  }
  const out = new Uint8Array(to.width * to.height);
  const edges = (length: number, cells: number) =>
    Int32Array.from({ length: cells + 1 }, (_, i) =>
      Math.round((i * length) / cells),
    );
  const xs = edges(from.width, to.width);
  const ys = edges(from.height, to.height);
  for (let y = 0; y < to.height; y++) {
    const bottom = Math.max(ys[y] + 1, ys[y + 1]);
    for (let x = 0; x < to.width; x++) {
      const right = Math.max(xs[x] + 1, xs[x + 1]);
      let sum = 0;
      for (let v = ys[y]; v < bottom; v++) {
        for (let u = xs[x]; u < right; u++) sum += data[v * from.width + u];
      }
      const many = (bottom - ys[y]) * (right - xs[x]);
      out[y * to.width + x] = Math.round(sum / many);
    }
  }
  return out;
}

/** The trimap of a box of a picture, from one of cells over all of it. */
function trimapIn(
  grid: Uint8Array,
  size: Size,
  picture: Size,
  { x, y, width, height }: PixelBox,
): Uint8Array {
  const out = new Uint8Array(width * height);
  const column = Int32Array.from({ length: width }, (_, i) =>
    Math.min(
      size.width - 1,
      Math.floor(((x + i + 0.5) * size.width) / picture.width),
    ),
  );
  for (let j = 0; j < height; j++) {
    const row =
      Math.min(
        size.height - 1,
        Math.floor(((y + j + 0.5) * size.height) / picture.height),
      ) * size.width;
    for (let i = 0; i < width; i++) out[j * width + i] = grid[row + column[i]];
  }
  return out;
}

/** Reads a picture as its cells: the mean color of each. */
const colorsOf =
  (cells: Cells): ReadPixels =>
  ({ x, y, width, height }) => {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let j = 0, p = 0; j < height; j++) {
      const row = Math.floor((y + j) / SIDE);
      for (let i = 0; i < width; i++, p += 4) {
        const column = Math.floor((x + i) / SIDE);
        const block = cells.block(column, row);
        const at = (((y + j) % SIDE) * SIDE + ((x + i) % SIDE)) * PER_CELL;
        for (let c = 0; c < 3; c++) out[p + c] = (block[at + c] * 255) / FULL;
        out[p + 3] = 255;
      }
    }
    return out;
  };

/** What the model says, held to what is sure. */
function held(alpha: Uint8Array, trimap: Uint8Array): Uint8Array {
  return alpha.map((value, p) => (trimap[p] === UNSURE ? value : trimap[p]));
}

/** The look at one size, by what the one before says of its cells. */
async function look(
  read: ReadPixels,
  size: Size,
  grid: Uint8Array,
  of: Size,
  sources: HairSources,
  at: (share: number) => void,
): Promise<Uint8Array> {
  const tiles = tilesOf(size, grid, of);
  // A sixteen-bit share of a byte: pieces of four squares add up to it.
  const sum = new Uint16Array(size.width * size.height);
  const known = trimapIn(grid, of, size, { x: 0, y: 0, ...size });
  for (const [i, tile] of tiles.entries()) {
    at(i / tiles.length);
    const { x, y, width, height, across, down } = tile;
    const box = { x, y, width, height };
    const trimap = trimapIn(grid, of, size, box);
    const alpha = held(
      await sources.ask({ width, height, rgba: read(box), trimap }),
      trimap,
    );
    for (let j = 0; j < height; j++) {
      const row = (y + j) * size.width + x;
      for (let k = 0; k < width; k++) {
        if (known[row + k] !== UNSURE) continue;
        sum[row + k] += alpha[j * width + k] * down[j] * across[k] * 256;
      }
    }
  }
  for (let p = 0; p < known.length; p++) {
    if (known[p] === UNSURE) known[p] = Math.min(255, Math.round(sum[p] / 256));
  }
  return known;
}

/**
 * The mask with its edge found again: `mask`, a byte a pixel of a picture
 * `size` large, asked about `reach` pixels round its edge and where `asked`
 * says (its cells of the first look, not 0). What is not asked about stays as it was.
 */
export async function hairFound(
  mask: Uint8Array | Uint8ClampedArray,
  size: Size,
  reach: number,
  sources: HairSources,
  asked: ((size: Size) => Uint8Array) | null = null,
): Promise<Uint8Array> {
  const long = Math.max(size.width, size.height);
  const small = Math.min(1, FIRST_SIDE / long);
  const first = {
    width: Math.max(1, Math.round(size.width * small)),
    height: Math.max(1, Math.round(size.height * small)),
  };
  const trimap = trimapOf(
    madeSize(mask, size, first),
    first,
    Math.max(1, reach * small),
    asked?.(first),
  );
  if (!trimap.includes(UNSURE)) return new Uint8Array(mask);
  sources.at?.(0);
  let alpha = held(
    await sources.ask({
      ...first,
      rgba: sources.picture(first)({ x: 0, y: 0, ...first }),
      trimap,
    }),
    trimap,
  );
  if (small < 1) {
    const grid = narrowed(alpha, trimap, first, ROUND);
    // About as long as so many squares.
    const at = (done: number) => sources.at?.(FIRST + done * (1 - FIRST));
    const read = sources.picture(size);
    const cell = cellOf(size);
    if (cell === 1) alpha = await look(read, size, grid, first, sources, at);
    else {
      const pixels = new PixelBlocks(size, read);
      const cells = new Cells(pixels, () => {}, cell);
      const seen = { width: cells.across, height: cells.down };
      const said = await look(colorsOf(cells), seen, grid, first, sources, at);
      const known = trimapIn(grid, first, seen, { x: 0, y: 0, ...seen });
      const take = sources.take ?? (async (steps) => finish(steps));
      const noise = (await sources.noise?.()) ?? null;
      alpha = await take(ontoPicture(said, known, cell, pixels, noise));
    }
  }
  // Outside the band it is the mask as it was, to the byte.
  const band = trimapIn(trimap, first, size, { x: 0, y: 0, ...size });
  for (let p = 0; p < alpha.length; p++) {
    if (band[p] !== UNSURE) alpha[p] = mask[p];
  }
  return alpha;
}
