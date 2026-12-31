import type { Tile } from '../../core/pixels/tiles';
import type { PixelBox } from '../../retouch/pixels';

/*
 * Which of the noise model's tiles goes next, and how long is left: what is
 * on the screen in its own pixels first, then the smaller copy of the
 * photo, then the rest of it. Pure.
 */

/** A picture's tiles wanted, and how much. */
export type Wanted<P> = {
  picture: P;
  tiles: readonly Tile[];
  /** Tiles there already, or at the model. */
  has(index: number): boolean;
  /** The part of the picture on the screen in its own pixels. */
  seen: PixelBox | null;
  /** The photo's smaller copy, which stands for all of it on the screen. */
  copy: boolean;
};

export const meets = (a: PixelBox, b: PixelBox) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** The tile to send next; null when every one is there or on its way. */
export function nextTile<P>(
  wanted: readonly Wanted<P>[],
): { picture: P; tile: Tile; index: number } | null {
  let best: { picture: P; tile: Tile; index: number } | null = null;
  let rank = Number.POSITIVE_INFINITY;
  for (const { picture, tiles, has, seen, copy } of wanted) {
    for (const [index, tile] of tiles.entries()) {
      const own = seen && meets(tile, seen) ? 0 : copy ? 1 : 2;
      if (own >= rank || has(index)) continue;
      best = { picture, tile, index };
      rank = own;
    }
    if (rank === 0) break;
  }
  return best;
}

/** The times kept to tell how long a tile takes: the last few, as a machine warms up and slows down. */
const TIMES = 8;
/** Tiles that have to be timed before a guess is said. */
const LEAST = 1;

/** How fast tiles come back, one after another. */
export class TilePace {
  private times: number[] = [];
  private last = 0;
  private first = true;

  /** The model was opened anew: its first tile takes longer, and tells nothing. */
  opened() {
    this.first = true;
  }

  /** A tile sent at `sent` came back at `now` (ms): it was at the model since the one before it came. */
  landed(sent: number, now: number) {
    const took = now - Math.max(sent, this.last);
    this.last = now;
    if (this.first) this.first = false;
    else this.times = [...this.times, took].slice(-TIMES);
  }

  /** Seconds until `tiles` more are there; undefined until it can be told. */
  left(tiles: number): number | undefined {
    if (this.times.length < LEAST) return undefined;
    const each = this.times.reduce((a, b) => a + b, 0) / this.times.length;
    return (each * tiles) / 1000;
  }
}
