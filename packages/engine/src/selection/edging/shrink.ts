import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import { finish, type Steps } from './plane';
import { PAINTED, type PaintedTile, tileBox } from './strokes';

/*
 * A mask, and what is painted on it, of a picture at the size it shows at:
 * the mean of all that falls on each pixel, by how much of it does.
 */

/** Rows made at once. */
const ROWS = 64;

/** Which of `from` pixels each of `to` starts at, and how much of that one is its own. */
function spansOf(from: number, to: number) {
  const starts = new Float64Array(to + 1);
  for (let i = 0; i <= to; i++) starts[i] = (i * from) / to;
  return starts;
}

/** A mask of a whole picture, a byte a pixel, made `of` that size (never larger). */
export function* shrinking(
  mask: Uint8Array | Uint8ClampedArray,
  { width, height }: Size,
  of: Size,
): Steps<Uint8Array<ArrayBuffer>> {
  const out = new Uint8Array(of.width * of.height);
  const across = spansOf(width, of.width);
  const down = spansOf(height, of.height);
  const sums = new Float64Array(of.width);
  // Up to each pixel of a row, all before it: a stretch is one less another.
  const before = new Float64Array(width + 1);
  const row = new Float64Array(of.width);
  let read = -1;
  for (let y = 0; y < of.height; y++) {
    sums.fill(0);
    const [top, bottom] = [down[y], down[y + 1]];
    for (let line = Math.floor(top); line < bottom && line < height; line++) {
      if (line !== read) {
        read = line;
        const at = line * width;
        let sum = 0;
        for (let x = 0; x < width; x++) {
          sum += mask[at + x];
          before[x + 1] = sum;
        }
        let last = 0;
        for (let x = 0; x < of.width; x++) {
          const end = across[x + 1];
          const whole = Math.min(width - 1, Math.floor(end));
          const upTo = before[whole] + mask[at + whole] * (end - whole);
          row[x] = upTo - last;
          last = upTo;
        }
      }
      const share = Math.min(bottom, line + 1) - Math.max(top, line);
      for (let x = 0; x < of.width; x++) sums[x] += row[x] * share;
    }
    const all = ((bottom - top) * width) / of.width;
    const to = y * of.width;
    for (let x = 0; x < of.width; x++) out[to + x] = sums[x] / all + 0.5;
    if (y % ROWS === ROWS - 1) yield;
  }
  return out;
}

/** The same at once. */
export const shrunk = (
  mask: Uint8Array | Uint8ClampedArray,
  size: Size,
  of: Size,
) => finish(shrinking(mask, size, of));

/** What of one tile falls on a smaller picture: sums, to be added to its neighbors'. */
type Patch = {
  /** On the smaller picture. */
  x: number;
  y: number;
  width: number;
  height: number;
  held: Float32Array;
  over: Float32Array;
  back: Float32Array;
  times: Uint8Array;
};

/**
 * What is painted, at a smaller size: each tile's own part is worked out
 * once, so a stroke more costs the tiles it is on.
 */
export class ShrunkPaint {
  private patches = new WeakMap<PaintedTile, Patch>();
  private made = new Map<number, PaintedTile | null>();
  private readonly across: Int32Array;
  private readonly down: Int32Array;
  private readonly wide: Int32Array;
  private readonly high: Int32Array;

  constructor(
    private readonly size: Size,
    readonly of: Size,
    private tiles: ReadonlyMap<number, PaintedTile>,
  ) {
    // Each pixel goes where its middle falls.
    const along = (from: number, to: number) => {
      const at = new Int32Array(from);
      const many = new Int32Array(to);
      for (let i = 0; i < from; i++) {
        at[i] = Math.min(to - 1, Math.floor(((i + 0.5) * to) / from));
        many[at[i]]++;
      }
      return [at, many];
    };
    [this.across, this.wide] = along(size.width, of.width);
    [this.down, this.high] = along(size.height, of.height);
  }

  /** Other tiles than before; those that are the same are not read again. */
  painted(tiles: ReadonlyMap<number, PaintedTile>) {
    this.tiles = tiles;
    this.made = new Map();
  }

  private patch(number: number, tile: PaintedTile): Patch {
    const known = this.patches.get(tile);
    if (known) return known;
    const { across, down } = this;
    const box = tileBox(number, this.size);
    const x = across[box.x];
    const y = down[box.y];
    const width = across[box.x + box.width - 1] - x + 1;
    const height = down[box.y + box.height - 1] - y + 1;
    const patch: Patch = {
      x,
      y,
      width,
      height,
      held: new Float32Array(width * height),
      over: new Float32Array(width * height),
      back: new Float32Array(width * height),
      times: new Uint8Array(width * height),
    };
    for (let j = 0, p = 0; j < box.height; j++) {
      const row = (down[box.y + j] - y) * width - x;
      for (let i = 0; i < box.width; i++, p++) {
        const to = row + across[box.x + i];
        patch.held[to] += tile.held[p];
        patch.over[to] += tile.over[p];
        patch.back[to] += tile.back[p];
        if (tile.times[p] > patch.times[to]) patch.times[to] = tile.times[p];
      }
    }
    this.patches.set(tile, patch);
    return patch;
  }

  /** A tile of the smaller picture; undefined where nothing is painted. */
  tile(number: number): PaintedTile | undefined {
    const known = this.made.get(number);
    if (known !== undefined) return known ?? undefined;
    const made = this.make(number);
    this.made.set(number, made);
    return made ?? undefined;
  }

  private make(number: number): PaintedTile | null {
    const { size, of, tiles } = this;
    const box = tileBox(number, of);
    const from = (at: number, all: number, to: number) =>
      Math.max(0, Math.floor((at * all) / to / PAINTED) - 1);
    const until = (at: number, all: number, to: number) =>
      Math.min(
        Math.ceil(all / PAINTED) - 1,
        Math.floor((at * all) / to / PAINTED) + 1,
      );
    const wide = Math.ceil(size.width / PAINTED);
    const last = until(box.x + box.width, size.width, of.width);
    const bottom = until(box.y + box.height, size.height, of.height);
    const many = box.width * box.height;
    let sums: Pick<Patch, 'held' | 'over' | 'back'> | null = null;
    const times = new Uint8Array(many);
    for (let ty = from(box.y, size.height, of.height); ty <= bottom; ty++) {
      for (let tx = from(box.x, size.width, of.width); tx <= last; tx++) {
        const tile = tiles.get(ty * wide + tx);
        if (!tile) continue;
        const patch = this.patch(ty * wide + tx, tile);
        const x0 = Math.max(box.x, patch.x);
        const x1 = Math.min(box.x + box.width, patch.x + patch.width);
        const y0 = Math.max(box.y, patch.y);
        const y1 = Math.min(box.y + box.height, patch.y + patch.height);
        if (x0 >= x1 || y0 >= y1) continue;
        sums ??= {
          held: new Float32Array(many),
          over: new Float32Array(many),
          back: new Float32Array(many),
        };
        for (let y = y0; y < y1; y++) {
          let p = (y - patch.y) * patch.width + x0 - patch.x;
          let o = (y - box.y) * box.width + x0 - box.x;
          for (let x = x0; x < x1; x++, p++, o++) {
            sums.held[o] += patch.held[p];
            sums.over[o] += patch.over[p];
            sums.back[o] += patch.back[p];
            if (patch.times[p] > times[o]) times[o] = patch.times[p];
          }
        }
      }
    }
    if (!sums) return null;
    const mean = (of: Float32Array) => {
      const out = new Uint8Array(many);
      for (let j = 0, p = 0; j < box.height; j++) {
        const high = this.high[box.y + j];
        for (let i = 0; i < box.width; i++, p++) {
          out[p] = of[p] / (high * this.wide[box.x + i]) + 0.5;
        }
      }
      return out;
    };
    return {
      held: mean(sums.held),
      over: mean(sums.over),
      back: mean(sums.back),
      times,
    };
  }
}

/** A box of a picture's straight RGBA (`of`: how large the whole is made), each pixel the mean of what falls on it. */
export function shrunkPixels(
  data: Uint8Array | Uint8ClampedArray,
  { width, height }: Size,
  { of, box }: { of: Size; box: PixelBox },
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(box.width * box.height * 4);
  if (of.width === width && of.height === height) {
    for (let y = 0; y < box.height; y++) {
      const from = ((box.y + y) * width + box.x) * 4;
      out.set(data.subarray(from, from + box.width * 4), y * box.width * 4);
    }
    return out;
  }
  // Each goes where its middle falls: as many or one more on each.
  const starts = (from: number, count: number, all: number, to: number) =>
    Int32Array.from({ length: count + 1 }, (_, i) =>
      Math.min(all, Math.ceil(((from + i) * all) / to - 0.5)),
    );
  const across = starts(box.x, box.width, width, of.width);
  const down = starts(box.y, box.height, height, of.height);
  const sums = new Float64Array(box.width * 4);
  for (let y = 0; y < box.height; y++) {
    sums.fill(0);
    for (let line = down[y]; line < down[y + 1]; line++) {
      for (let x = 0; x < box.width; x++) {
        const end = (line * width + across[x + 1]) * 4;
        for (let p = (line * width + across[x]) * 4; p < end; p += 4) {
          sums[x * 4] += data[p];
          sums[x * 4 + 1] += data[p + 1];
          sums[x * 4 + 2] += data[p + 2];
          sums[x * 4 + 3] += data[p + 3];
        }
      }
    }
    const high = down[y + 1] - down[y];
    for (let x = 0; x < box.width; x++) {
      const many = Math.max(1, high * (across[x + 1] - across[x]));
      for (let c = 0; c < 4; c++) {
        out[(y * box.width + x) * 4 + c] = sums[x * 4 + c] / many + 0.5;
      }
    }
  }
  return out;
}
