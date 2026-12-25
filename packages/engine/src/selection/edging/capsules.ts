import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import { byte } from './plane';

/*
 * What a brush covers, worked out from the way it went: how much of each
 * pixel is within its half width of the line drawn, a pixel's edge smooth,
 * or, for what is found under it, going over slowly from its edge in. The
 * same wherever it is worked out, a tile or a cell at a time.
 */

/** A piece of the way, in pixels of the picture; a dot is one of no length. */
type Piece = { ax: number; ay: number; bx: number; by: number };

export type Swath = {
  pieces: Piece[];
  /** Half the brush's width, in pixels. */
  reach: number;
  size: Size;
};

/** How far a point is from a piece. */
function away({ ax, ay, bx, by }: Piece, x: number, y: number): number {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const t = long
    ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long))
    : 0;
  const [ex, ey] = [x - ax - t * dx, y - ay - t * dy];
  return Math.sqrt(ex * ex + ey * ey);
}

/** Points left out where the way without them is within `slack` pixels of them (Douglas and Peucker). */
function straightened(xy: Float64Array, slack: number): number[] {
  const many = xy.length / 2;
  const keep = new Uint8Array(many);
  keep[0] = 1;
  keep[many - 1] = 1;
  const open: [number, number][] = [[0, many - 1]];
  for (let span = open.pop(); span; span = open.pop()) {
    const [from, to] = span;
    const piece = {
      ax: xy[from * 2],
      ay: xy[from * 2 + 1],
      bx: xy[to * 2],
      by: xy[to * 2 + 1],
    };
    let [most, at] = [slack, -1];
    for (let i = from + 1; i < to; i++) {
      const far = away(piece, xy[i * 2], xy[i * 2 + 1]);
      if (far > most) {
        most = far;
        at = i;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    open.push([from, at], [at, to]);
  }
  return Array.from(keep.keys()).filter((i) => keep[i]);
}

/** Pieces are cut to at most this long: each is near few tiles. */
const LONGEST = 256;

/** The way a brush went: points 0–1 of a picture, its width in pixels, followed to `slack` pixels. */
export function swathOf(
  points: readonly number[],
  width: number,
  size: Size,
  slack: number,
): Swath {
  const xy = Float64Array.from(
    points,
    (value, i) => value * (i % 2 ? size.height : size.width),
  );
  const kept = straightened(xy, slack);
  const pieces: Piece[] = [];
  const point = (i: number) => ({ x: xy[i * 2], y: xy[i * 2 + 1] });
  if (kept.length === 1 || xy.length === 2) {
    const { x, y } = point(0);
    pieces.push({ ax: x, ay: y, bx: x, by: y });
  }
  for (let k = 1; k < kept.length; k++) {
    const [a, b] = [point(kept[k - 1]), point(kept[k])];
    const cuts = Math.max(
      1,
      Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / LONGEST),
    );
    for (let c = 0; c < cuts; c++) {
      const on = (t: number) => ({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
      const [p, q] = [on(c / cuts), on((c + 1) / cuts)];
      pieces.push({ ax: p.x, ay: p.y, bx: q.x, by: q.y });
    }
  }
  return { pieces, reach: width / 2, size };
}

/** Where along the line at height `y` is within `reach` of a piece, into `out`; false when nowhere is. */
function chord(
  { ax, ay, bx, by }: Piece,
  y: number,
  reach: number,
  out: Float64Array,
): boolean {
  let [left, right] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const end = (x: number, middle: number) => {
    const down = y - middle;
    const over = reach * reach - down * down;
    if (over < 0) return;
    const by = Math.sqrt(over);
    left = Math.min(left, x - by);
    right = Math.max(right, x + by);
  };
  end(ax, ay);
  end(bx, by);
  const [dx, dy] = [bx - ax, by - ay];
  const long = Math.sqrt(dx * dx + dy * dy);
  if (long > 0 && dy !== 0) {
    // Its two sides, as far off as it reaches.
    const [nx, ny] = [(-dy / long) * reach, (dx / long) * reach];
    for (const way of [-1, 1]) {
      const t = (y - ay - ny * way) / dy;
      if (t < 0 || t > 1) continue;
      const x = ax + nx * way + t * dx;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  } else if (long > 0 && Math.abs(y - ay) <= reach) {
    left = Math.min(left, ax, bx);
    right = Math.max(right, ax, bx);
  }
  out[0] = left;
  out[1] = right;
  return left <= right;
}

/**
 * How much of each pixel of a box a swath covers, 0–255, into `out` (the
 * box's own rows). `fade`: over how many pixels in from its edge it comes
 * to all; 0: a pixel's edge, smooth. False when none is covered.
 */
export function coverOf(
  { pieces, reach }: Swath,
  box: PixelBox,
  fade: number,
  out: Uint8Array,
): boolean {
  out.fill(0, 0, box.width * box.height);
  const outer = fade > 0 ? reach : reach + 0.5;
  const inner = fade > 0 ? reach - fade : reach - 0.5;
  const least = Math.min(outer, 0.75);
  const span = Math.max(outer, least);
  const ends = new Float64Array(2);
  const all = new Float64Array(2);
  let any = false;
  for (const piece of pieces) {
    const { ax, ay, bx, by } = piece;
    if (
      Math.max(ax, bx) + span < box.x ||
      Math.min(ax, bx) - span > box.x + box.width ||
      Math.max(ay, by) + span < box.y ||
      Math.min(ay, by) - span > box.y + box.height
    ) {
      continue;
    }
    const top = Math.max(0, Math.floor(Math.min(ay, by) - span - 0.5) - box.y);
    const bottom = Math.min(
      box.height - 1,
      Math.ceil(Math.max(ay, by) + span) - box.y,
    );
    for (let j = top; j <= bottom; j++) {
      const y = box.y + j + 0.5;
      if (!chord(piece, y, span, ends)) continue;
      const from = Math.max(0, Math.ceil(ends[0] - 0.5) - box.x);
      const to = Math.min(box.width - 1, Math.floor(ends[1] - 0.5) - box.x);
      if (from > to) continue;
      const row = j * box.width;
      let [begin, end] = [to + 1, to + 1];
      if (inner > 0 && chord(piece, y, inner, all)) {
        begin = Math.max(from, Math.ceil(all[0] - 0.5) - box.x);
        end = Math.min(to, Math.floor(all[1] - 0.5) - box.x) + 1;
        if (begin < end) {
          out.fill(255, row + begin, row + end);
          any = true;
        } else end = begin = to + 1;
      }
      for (let i = from; i <= to; i++) {
        if (i === begin && begin < end) {
          i = end - 1;
          continue;
        }
        if (out[row + i] === 255) continue;
        const far = away(piece, box.x + i + 0.5, y);
        let share = outer - far;
        if (fade > 0) {
          share = Math.min(1, Math.max(0, share / fade));
          share = share * share * (3 - 2 * share);
        }
        const covered = byte(255 * share);
        if (covered > out[row + i]) {
          out[row + i] = covered;
          any = true;
        }
      }
    }
  }
  return any;
}

/** The squares of `cell` pixels whose middle is within `reach` of a swath's way: `see` each, some more than once. */
export function cellsUnder(
  { pieces, size }: Swath,
  cell: number,
  reach: number,
  see: (row: number, from: number, to: number) => void,
): void {
  const across = Math.ceil(size.width / cell);
  const down = Math.ceil(size.height / cell);
  const ends = new Float64Array(2);
  for (const piece of pieces) {
    const top = Math.max(
      0,
      Math.ceil((Math.min(piece.ay, piece.by) - reach) / cell - 0.5),
    );
    const bottom = Math.min(
      down - 1,
      Math.floor((Math.max(piece.ay, piece.by) + reach) / cell - 0.5),
    );
    for (let row = top; row <= bottom; row++) {
      if (!chord(piece, (row + 0.5) * cell, reach, ends)) continue;
      const from = Math.max(0, Math.ceil(ends[0] / cell - 0.5));
      const to = Math.min(across - 1, Math.floor(ends[1] / cell - 0.5));
      if (from <= to) see(row, from, to);
    }
  }
}

/** The tiles of `side` pixels a swath comes within `reach` pixels of, numbered along the rows, each once. */
export function tilesUnder(
  { pieces, size }: Swath,
  side: number,
  reach: number,
): number[] {
  const across = Math.ceil(size.width / side);
  const down = Math.ceil(size.height / side);
  const found = new Set<number>();
  for (const { ax, ay, bx, by } of pieces) {
    const least = (at: number) => Math.max(0, Math.floor((at - reach) / side));
    const most = (at: number, many: number) =>
      Math.min(many - 1, Math.floor((at + reach) / side));
    const right = most(Math.max(ax, bx), across);
    const bottom = most(Math.max(ay, by), down);
    for (let y = least(Math.min(ay, by)); y <= bottom; y++) {
      for (let x = least(Math.min(ax, bx)); x <= right; x++) {
        found.add(y * across + x);
      }
    }
  }
  return [...found].sort((a, b) => a - b);
}
