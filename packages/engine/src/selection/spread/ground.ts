import type { Pixels } from '../../core/palette';
import {
  type Borders,
  CHANNELS,
  type Grain,
  makeTile,
  meetingAcross,
  seenSize,
  type Tile,
} from './cells';
import type { Span } from './strokes';

/*
 * The cells of a picture round a brush as one graph: every cell of the
 * tiles it comes near, its color and place, and where it meets others.
 * Tiles are kept, so a hand that goes on has only new ones made. Pure.
 */

/** A picture brushes select on, and its tiles made so far. */
export class SeenPicture {
  private readonly tiles = new Map<string, Tile>();
  private readonly across = new Map<string, Borders>();
  private last: Ground | null = null;
  /** Bytes its tiles take. */
  bytes = 0;

  constructor(readonly pixels: Pixels) {}

  tile(grain: Grain, tx: number, ty: number): Tile {
    const key = `${grain.cell} ${tx} ${ty}`;
    let tile = this.tiles.get(key);
    if (!tile) {
      tile = makeTile(this.pixels, grain, tx, ty);
      this.tiles.set(key, tile);
      // Its colors, borders and rims take about as much as a fourth of its pixels.
      this.bytes += tile.labels.length * 1.25;
    }
    return tile;
  }

  /** Whether a tile is made already. */
  has = (grain: Grain, tx: number, ty: number) =>
    this.tiles.has(`${grain.cell} ${tx} ${ty}`);

  meeting(grain: Grain, tx: number, ty: number, below: boolean): Borders {
    const key = `${grain.cell} ${tx} ${ty} ${below}`;
    let found = this.across.get(key);
    if (!found) {
      found = meetingAcross(
        this.tile(grain, tx, ty),
        below ? this.tile(grain, tx, ty + 1) : this.tile(grain, tx + 1, ty),
        below,
      );
      this.across.set(key, found);
    }
    return found;
  }

  /** The cells of these tiles; the same as last time when they are the same. */
  ground(grain: Grain, tiles: Span): Ground {
    const { last } = this;
    const same =
      last?.grain.cell === grain.cell &&
      last.tiles.left === tiles.left &&
      last.tiles.top === tiles.top &&
      last.tiles.right === tiles.right &&
      last.tiles.bottom === tiles.bottom;
    if (last && same) return last;
    this.last = new Ground(this, grain, tiles);
    return this.last;
  }
}

/** The tiles that hold a box of the picture's pixels, on the picture. */
export function tilesIn(box: Span, size: Pixels, grain: Grain): Span {
  const { pixel, side } = grain;
  const seen = seenSize(size, grain);
  const step = pixel * side;
  const last = (all: number) => Math.ceil(all / side);
  return {
    left: Math.max(0, Math.floor(box.left / step)),
    top: Math.max(0, Math.floor(box.top / step)),
    right: Math.min(last(seen.width), Math.ceil(box.right / step)),
    bottom: Math.min(last(seen.height), Math.ceil(box.bottom / step)),
  };
}

export class Ground {
  /** All its tiles, on the copy. */
  readonly span: Span;
  /** The number of each tile's first cell, row by row. */
  readonly first: Int32Array;
  readonly count: number;
  /** Pixels of the copy in each cell, and its color. */
  readonly size: Float32Array;
  readonly mean: Float32Array;
  /** About where each is, in pixels of the picture. */
  readonly x: Float32Array;
  readonly y: Float32Array;
  /** Which two cells meet, over how many pixels, how strong the edge is there on average. */
  readonly a: Int32Array;
  readonly b: Int32Array;
  readonly length: Float32Array;
  readonly strength: Float32Array;
  /** Of each cell, the numbers of its borders: those from `start[cell]` up to the next cell's. */
  readonly start: Int32Array;
  readonly borders: Int32Array;

  constructor(
    readonly seen: SeenPicture,
    readonly grain: Grain,
    readonly tiles: Span,
  ) {
    const { left, top, right, bottom } = tiles;
    const { side, pixel, cell } = grain;
    const across = right - left;
    const all: Tile[] = [];
    this.first = new Int32Array(across * (bottom - top) + 1);
    for (let ty = top; ty < bottom; ty++) {
      for (let tx = left; tx < right; tx++) {
        const tile = seen.tile(grain, tx, ty);
        this.first[all.length + 1] = this.first[all.length] + tile.count;
        all.push(tile);
      }
    }
    const copy = seenSize(seen.pixels, grain);
    this.span = {
      left: left * side,
      top: top * side,
      right: Math.min(copy.width, right * side),
      bottom: Math.min(copy.height, bottom * side),
    };
    this.count = this.first[all.length];
    this.size = new Float32Array(this.count);
    this.mean = new Float32Array(this.count * CHANNELS);
    this.x = new Float32Array(this.count);
    this.y = new Float32Array(this.count);

    const parts: { from: number; to: number; borders: Borders }[] = [];
    all.forEach((tile, i) => {
      const from = this.first[i];
      this.size.set(tile.size, from);
      this.mean.set(tile.mean, from * CHANNELS);
      const tx = left + (i % across);
      const ty = top + Math.floor(i / across);
      const along = Math.ceil(tile.width / (cell / pixel));
      for (let k = 0; k < tile.count; k++) {
        this.x[from + k] = tx * side * pixel + ((k % along) + 0.5) * cell;
        this.y[from + k] =
          ty * side * pixel + (Math.floor(k / along) + 0.5) * cell;
      }
      parts.push({ from, to: from, borders: tile.borders });
      if (tx + 1 < right) {
        const borders = seen.meeting(grain, tx, ty, false);
        parts.push({ from, to: this.first[i + 1], borders });
      }
      if (ty + 1 < bottom) {
        const borders = seen.meeting(grain, tx, ty, true);
        parts.push({ from, to: this.first[i + across], borders });
      }
    });

    const pairs = parts.reduce((sum, { borders }) => sum + borders.a.length, 0);
    this.a = new Int32Array(pairs);
    this.b = new Int32Array(pairs);
    this.length = new Float32Array(pairs);
    this.strength = new Float32Array(pairs);
    let at = 0;
    for (const { from, to, borders } of parts) {
      const { a, b, length, strength } = borders;
      for (let i = 0; i < a.length; i++, at++) {
        this.a[at] = from + a[i];
        this.b[at] = to + b[i];
        this.length[at] = length[i];
        this.strength[at] = strength[i] / length[i];
      }
    }
    this.start = new Int32Array(this.count + 1);
    for (let i = 0; i < pairs; i++) {
      this.start[this.a[i] + 1]++;
      this.start[this.b[i] + 1]++;
    }
    for (let i = 0; i < this.count; i++) this.start[i + 1] += this.start[i];
    const fill = this.start.slice(0, this.count);
    this.borders = new Int32Array(2 * pairs);
    for (let i = 0; i < pairs; i++) {
      this.borders[fill[this.a[i]]++] = i;
      this.borders[fill[this.b[i]]++] = i;
    }
  }

  /** Goes over its tiles: each, the number of its first cell, and where it is in `span`. */
  *each(): Generator<{ tile: Tile; from: number; left: number; top: number }> {
    const { left, top, right, bottom } = this.tiles;
    const { side } = this.grain;
    let i = 0;
    for (let ty = top; ty < bottom; ty++) {
      for (let tx = left; tx < right; tx++, i++) {
        yield {
          tile: this.seen.tile(this.grain, tx, ty),
          from: this.first[i],
          left: tx * side - this.span.left,
          top: ty * side - this.span.top,
        };
      }
    }
  }
}
