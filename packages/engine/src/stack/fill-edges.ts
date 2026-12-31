import type { TileBox } from '../core/pixels/picture-tiles';
import {
  cellsOf,
  isMarked,
  markedIn,
  markFilled,
  SHOWN_ALPHA,
} from '../retouch/fill-match';
import { inpaint } from '../retouch/patch-match';
import {
  inpaintParallel,
  matchParallel,
} from '../retouch/patch-match-parallel';
import type { LevelPixels } from '../retouch/pixels';
import type { StitchPixels } from './panorama';

/*
 * Lightroom's Fill Edges: the clear a stitched panorama leaves round its
 * edge filled from the picture itself (content-aware, the same PatchMatch
 * as Content-aware fill), so nothing is cropped off; Photoshop's
 * content-aware straightening fills its corners the same way. The GPU
 * engine fills it by the parallel fill (`layers/panorama/edges-gpu.ts`),
 * a large picture piece by piece: where the pieces lie and their order is
 * worked out here (`fillPieces`), from the picture alone. Pure.
 */

/** Alpha below which a pixel is clear, to be filled. */
export const CLEAR = 128;
/** The same of 0–1, the float a shader reads it as: the CPU and the GPU agree on every pixel. */
export const CLEAR_ALPHA = SHOWN_ALPHA;

/**
 * The most the GPU's content-aware fill holds a pixel of the area it fills
 * (`render/gpu/patch-match.ts`, the hole's box all of it): the area, its
 * smaller levels, the patches' matches and costs, and the pictures of the
 * hole's box it writes in turn.
 */
export const FILL_BYTES_A_PIXEL = 101;

/** How a fill is divided: in the fewest pieces of at most `whole` pixels that each have `round` px round the part they fill to take its texture from (or the picture's own edge). */
export type FillCut = { whole: number; round: number };

/**
 * By the picture's size alone, never by the memory a machine has, so the
 * same document is filled alike everywhere. 48 MP holds 4.8 GB, within an
 * 8 GB Mac's budget; a larger piece keeps a pattern in step farther than
 * a smaller one.
 */
export const FILL_CUT: FillCut = { whole: 48e6, round: 1024 };

/** A piece of a fill: the part it fills, and the area it is filled in. */
export type FillPiece = { core: TileBox; around: TileBox };

type Size = { width: number; height: number };

/** The least a piece takes of a side `length` px long divided in `count`: its part, and `round` px each way that has more of the picture. */
const sideOf = (length: number, count: number, round: number) =>
  Math.min(length, Math.ceil(length / count) + Math.min(count - 1, 2) * round);

/** The fewest parts of a side `length` px long whose pieces take at most `most` px of it. */
function fewestParts(length: number, most: number, round: number): number {
  for (const count of [1, 2]) {
    if (sideOf(length, count, round) <= most) return count;
  }
  const part = most - 2 * round;
  return part > 0 ? Math.ceil(length / part) : Number.POSITIVE_INFINITY;
}

/**
 * How many parts a picture is filled in across and down, and the size of
 * a piece: along its long side in the fewest that fit `whole`, each as
 * long as that lets it be, its short side whole unless dividing that too
 * makes fewer.
 */
function layoutOf({ width, height }: Size, { whole, round }: FillCut) {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  let least = Number.POSITIVE_INFINITY;
  let [along, by, reach, side] = [1, 1, long, short];
  for (let parts = 1; parts < least; parts++) {
    const taken = sideOf(short, parts, round);
    const most = Math.min(long, Math.floor(whole / taken));
    const count = fewestParts(long, most, round);
    if (count * parts < least) {
      least = count * parts;
      [along, by, reach, side] = [count, parts, most, taken];
    }
  }
  return width >= height
    ? { across: along, down: by, piece: { width: reach, height: side } }
    : { across: by, down: along, piece: { width: side, height: reach } };
}

/** The parts of a picture filled one at a time, row by row: all of it when it is filled whole. */
export function fillCores(size: Size, cut: FillCut = FILL_CUT): TileBox[] {
  const { across, down } = layoutOf(size, cut);
  const width = Math.ceil(size.width / across);
  const height = Math.ceil(size.height / down);
  return Array.from({ length: across * down }, (_, i) => {
    const x = (i % across) * width;
    const y = Math.floor(i / across) * height;
    return {
      x,
      y,
      width: Math.min(width, size.width - x),
      height: Math.min(height, size.height - y),
    };
  });
}

/** Where a piece `size` px long starts, its part of the side (`length` px) in its middle where the picture goes on both ways. */
const startOf = (from: number, part: number, size: number, length: number) =>
  Math.max(0, Math.min(length - size, from + Math.floor((part - size) / 2)));

/**
 * The pieces to fill in order, given how many pixels of each core
 * (`fillCores`) are clear: the one with the least clear on it and the
 * cores round it first, as a filled one is picture for the next; none for
 * a core with nothing clear.
 */
export function fillPieces(
  size: Size,
  clear: ArrayLike<number>,
  cut: FillCut = FILL_CUT,
): FillPiece[] {
  const { across, down, piece } = layoutOf(size, cut);
  const cores = fillCores(size, cut);
  const left = Float64Array.from(clear);
  const share = (at: number) => {
    const x = at % across;
    const y = (at - x) / across;
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, y - 1); j <= Math.min(down - 1, y + 1); j++) {
      for (let i = Math.max(0, x - 1); i <= Math.min(across - 1, x + 1); i++) {
        sum += left[j * across + i];
        count++;
      }
    }
    return sum / count;
  };
  const pieces: FillPiece[] = [];
  for (;;) {
    let next = -1;
    let least = Number.POSITIVE_INFINITY;
    for (let at = 0; at < left.length; at++) {
      if (!left[at]) continue;
      const s = share(at);
      if (s < least) {
        least = s;
        next = at;
      }
    }
    if (next < 0) return pieces;
    left[next] = 0;
    const core = cores[next];
    pieces.push({
      core,
      around: {
        x: startOf(core.x, core.width, piece.width, size.width),
        y: startOf(core.y, core.height, piece.height, size.height),
        ...piece,
      },
    });
  }
}

/**
 * The least of a piece's area that is stitched picture, one in this many
 * pixels, for its patches to be kept off the rim of what is filled beside
 * it: with less left to copy the fill is a smear, worse than a line.
 */
const LEAST_PICTURE = 8;

/**
 * Whether piece `index` of them, `clear` pixels of its area clear before
 * any was filled, takes no patches from the rim (`rimIn`) of what the
 * pieces before it filled. Whole numbers: the same wherever it is asked.
 */
export const leavesRim = (
  { around: { width, height } }: FillPiece,
  index: number,
  clear: number,
) => index > 0 && (width * height - clear) * LEAST_PICTURE >= width * height;

/**
 * The rim, in `around`, of what is filled so far of `picture` (`holes` what
 * was clear before, `markFilled`): 1 at each filled pixel that touches the
 * stitched picture, left, right, up or down. There a little step of light
 * is left, and a patch copied from over it would draw it as a sharp line
 * across the next piece's sky.
 */
function rimIn(
  { data, width, height }: LevelPixels,
  holes: Uint32Array,
  around: TileBox,
): Uint8Array {
  const { cellsW } = cellsOf(width, height);
  const wasClear = (x: number, y: number) => isMarked(holes, cellsW, x, y);
  const isStitched = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && !wasClear(x, y);
  return Uint8Array.from({ length: around.width * around.height }, (_, i) => {
    const x = around.x + (i % around.width);
    const y = around.y + Math.floor(i / around.width);
    if (!wasClear(x, y) || data[(y * width + x) * 4 + 3] < CLEAR_ALPHA) {
      return 0;
    }
    return isStitched(x - 1, y) ||
      isStitched(x + 1, y) ||
      isStitched(x, y - 1) ||
      isStitched(x, y + 1)
      ? 1
      : 0;
  });
}

/**
 * `picture` (RGBA, 0–1 floats) with its clear filled by `fill`, piece by
 * piece, and every pixel opaque. `fill` gives its area's floats with the
 * hole (1) filled and brought to what is round it, no patch of it from
 * where `avoid` is (1); `match`, when the picture is not one piece, brings
 * all that was filled (`markFilled`'s bits) to what is round it, in place,
 * once every piece is in.
 */
export function filledInPieces(
  { data, width, height }: LevelPixels,
  fill: (
    area: LevelPixels,
    hole: Uint8Array,
    avoid?: Uint8Array,
  ) => ArrayLike<number>,
  cut: FillCut = FILL_CUT,
  match?: (picture: LevelPixels, holes: Uint32Array) => void,
): Float32Array {
  const out = data.slice();
  const isClear = (p: number) => out[p * 4 + 3] < CLEAR_ALPHA;
  const { cellsW, cellsH } = cellsOf(width, height);
  const holes = new Uint32Array(cellsW * cellsH * 2);
  const cores = fillCores({ width, height }, cut);
  const clear = cores.map((core) => {
    let count = 0;
    for (let y = core.y; y < core.y + core.height; y++) {
      for (let x = core.x; x < core.x + core.width; x++) {
        if (!isClear(y * width + x)) continue;
        markFilled(holes, cellsW, x, y);
        count++;
      }
    }
    return count;
  });
  const pieces = fillPieces({ width, height }, clear, cut);
  const clearAround = pieces.map(({ around }) =>
    markedIn(holes, cellsW, around),
  );
  for (const [i, piece] of pieces.entries()) {
    const { core, around } = piece;
    const area = new Float32Array(around.width * around.height * 4);
    const hole = new Uint8Array(around.width * around.height);
    for (let y = 0; y < around.height; y++) {
      const from = (around.y + y) * width + around.x;
      area.set(
        out.subarray(from * 4, (from + around.width) * 4),
        y * around.width * 4,
      );
      for (let x = 0; x < around.width; x++) {
        if (isClear(from + x)) hole[y * around.width + x] = 1;
      }
    }
    const filled = fill(
      { data: area, width: around.width, height: around.height },
      hole,
      leavesRim(piece, i, clearAround[i])
        ? rimIn({ data: out, width, height }, holes, around)
        : undefined,
    );
    for (let y = 0; y < core.height; y++) {
      for (let x = 0; x < core.width; x++) {
        const from =
          ((core.y + y - around.y) * around.width + core.x + x - around.x) * 4;
        const to = ((core.y + y) * width + core.x + x) * 4;
        for (let c = 0; c < 3; c++) out[to + c] = filled[from + c];
        out[to + 3] = 1;
      }
    }
  }
  if (cores.length > 1 && pieces.length) {
    match?.({ data: out, width, height }, holes);
  }
  for (let i = 3; i < out.length; i += 4) out[i] = 1;
  return out;
}

/**
 * `picture`'s clear filled by the parallel fill's reference: what the
 * GPU's Fill Edges (`layers/panorama/edges-gpu.ts`) is held to, whole and
 * in pieces.
 */
export const filledParallel = (
  picture: LevelPixels,
  cut: FillCut = FILL_CUT,
  seed = 1,
): Float32Array =>
  filledInPieces(
    picture,
    ({ data, width, height }, hole, avoid) =>
      inpaintParallel(data, width, height, hole, { seed, avoid }),
    cut,
    matchParallel,
  );

/**
 * `pixels` with its clear filled from the rest and every pixel opaque; or,
 * given `hole` (1 where to fill), only there and opaque there.
 */
export function fillEdges<T extends StitchPixels>(
  pixels: T,
  given?: Uint8Array,
): T {
  const { data, width, height } = pixels;
  const hole = given ?? new Uint8Array(width * height);
  let holes = 0;
  for (let p = 0; p < hole.length; p++) {
    if (given ? hole[p] : data[p * 4 + 3] < CLEAR) {
      hole[p] = 1;
      holes++;
    }
  }
  if (!holes) return pixels;
  const filled = inpaint(pixels, hole);
  for (let p = 0; p < hole.length; p++) {
    if (!given || hole[p]) filled.data[p * 4 + 3] = 255;
  }
  return filled;
}
