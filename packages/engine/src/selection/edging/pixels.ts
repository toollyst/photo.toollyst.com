import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import type { ReadPixels } from './plane';

/** Squares a picture is read by, in pixels. */
export const READ = 512;
/** Squares kept at once: about 100 MB, all of a photo of 24 MP. An edge that goes all round one is read once. */
const KEPT = 100;

/**
 * A picture's pixels, read a square at a time where they are asked for and
 * the last ones kept: along an edge the same are looked at again and again,
 * and the rest of the picture never is.
 */
export class PixelBlocks {
  private readonly kept = new Map<number, Uint8Array | Uint8ClampedArray>();
  readonly across: number;

  /** `read` hands a box of the picture over. */
  constructor(
    readonly size: Size,
    private read: ReadPixels,
  ) {
    this.across = Math.ceil(size.width / READ);
  }

  /** The same picture, at hand somewhere else now: what was read stays. */
  readFrom(read: ReadPixels) {
    this.read = read;
  }

  /** The square `column`, `row` of the picture, straight RGBA, as wide as is on the picture (`wide`). */
  at(column: number, row: number): Uint8Array | Uint8ClampedArray {
    const key = row * this.across + column;
    const known = this.kept.get(key);
    if (known) {
      this.kept.delete(key);
      this.kept.set(key, known);
      return known;
    }
    const { width, height } = this.size;
    const [x, y] = [column * READ, row * READ];
    const made = this.read({
      x,
      y,
      width: Math.min(READ, width - x),
      height: Math.min(READ, height - y),
    });
    this.kept.set(key, made);
    if (this.kept.size > KEPT) {
      const [oldest] = this.kept.keys();
      this.kept.delete(oldest);
    }
    return made;
  }

  /** How many pixels a row of the squares in `column` has. */
  wide(column: number): number {
    return Math.min(READ, this.size.width - column * READ);
  }

  /** Bytes kept now. */
  get bytes(): number {
    let sum = 0;
    for (const each of this.kept.values()) sum += each.byteLength;
    return sum;
  }

  clear() {
    this.kept.clear();
  }
}

/** The pixels `from` to `to` of row `y` as a picture is read, a square of it at a time: the square, where in it the first of them is, and which they are. */
export function eachRun(
  pixels: PixelBlocks,
  y: number,
  from: number,
  to: number,
  use: (
    square: Uint8Array | Uint8ClampedArray,
    p: number,
    from: number,
    to: number,
  ) => void,
): void {
  const row = Math.floor(y / READ);
  for (let x = from; x < to; ) {
    const column = Math.floor(x / READ);
    const end = Math.min(to, (column + 1) * READ);
    const p = ((y - row * READ) * pixels.wide(column) + x - column * READ) * 4;
    use(pixels.at(column, row), p, x, end);
    x = end;
  }
}

/**
 * Reads a picture of which a box alone is at hand: `read` hands over what is
 * in it, counted from its own corner, and past its sides they go on.
 */
export const onlyIn =
  (read: ReadPixels, { x, y, width, height }: PixelBox): ReadPixels =>
  (box) => {
    const left = Math.max(x, Math.min(x + width - 1, box.x));
    const top = Math.max(y, Math.min(y + height - 1, box.y));
    const right = Math.min(x + width, Math.max(x + 1, box.x + box.width));
    const bottom = Math.min(y + height, Math.max(y + 1, box.y + box.height));
    const inner = {
      x: left - x,
      y: top - y,
      width: right - left,
      height: bottom - top,
    };
    const data = read(inner);
    if (inner.width === box.width && inner.height === box.height) return data;
    const from = new Uint32Array(
      data.buffer,
      data.byteOffset,
      inner.width * inner.height,
    );
    const out = new Uint32Array(box.width * box.height);
    for (let j = 0; j < box.height; j++) {
      const line = Math.min(inner.height - 1, Math.max(0, box.y + j - top));
      const row = line * inner.width;
      const to = j * box.width;
      const begin = Math.min(box.width, Math.max(0, left - box.x));
      const end = Math.max(begin, Math.min(box.width, right - box.x));
      out.fill(from[row], to, to + begin);
      out.set(
        from.subarray(row + box.x + begin - left, row + box.x + end - left),
        to + begin,
      );
      out.fill(from[row + inner.width - 1], to + end, to + box.width);
    }
    return new Uint8Array(out.buffer);
  };
