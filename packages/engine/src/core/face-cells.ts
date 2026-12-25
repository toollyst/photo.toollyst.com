import type { Size } from './types';

/*
 * A 3D object's flat faces (`three-d.ts`), laid one over another, made
 * cells to draw them in: the parts of each that show, cut into boxes.
 * Faces are drawn many to a page and laid at once (`render/face-pages.ts`),
 * and what is paid for there is the boxes' area, most of it behind other
 * faces once an object is large (docs/build/items/E-22.md, 2). So the
 * faces are gone through once from the last to the first: a convex one
 * that wholly covers a tile of the picture hides that tile of every face
 * before it (a face's color is opaque, and a pixel wholly covered keeps
 * nothing of what was there), and a face is drawn where its tiles still
 * show, a box for each run of rows that costs less joined than apart.
 * Pure: pixels in, boxes out.
 */

/** Faces in the order they are laid, their corners in the picture's pixels. */
export type FlatFaces = {
  /** Corners, x and y in turn, loop after loop, face after face. */
  points: Float64Array;
  /** Where each loop begins among `points` (in points, not numbers), and past the last one. */
  loops: Int32Array;
  /** Where each face begins among `loops`, and past the last one. */
  faces: Int32Array;
};

export type CellWays = {
  /** A tile's side, in pixels; larger than the picture, nothing is hidden. */
  tile: number;
  /** Boxes one over the other are joined where that adds fewer pixels than this: what a box of its own costs. */
  join: number;
  /** How far past its outline a face is drawn (the hair of its color round it), in pixels. */
  reach: number;
};

/** The boxes the faces are drawn in: x, y, width, height in turn. */
export type FaceCells = {
  boxes: number[];
  /** Each face's boxes, by number: from `from[face]` up to `to[face]`; none where it is hidden. */
  from: Int32Array;
  to: Int32Array;
  /**
   * Whether each box cuts its face short (1): it is drawn past the box's
   * edge, over what is beside it on a page, unless clipped to it.
   */
  cut: number[];
};

/** Clear pixels round what a face covers: its edge pixels, and room for how a canvas draws them. */
const CLEAR = 2;
/** How far inside a face a tile must lie to be hidden by it: no edge pixel of the face in it, however drawn. */
const INSIDE = 1.5;

/** The parts of `faces` that show on a picture of `size`, as boxes in it. */
export function shownCells(
  { points, loops, faces }: FlatFaces,
  { width, height }: Size,
  { tile, join, reach }: CellWays,
): FaceCells {
  const count = faces.length - 1;
  const cells: FaceCells = {
    boxes: [],
    from: new Int32Array(count),
    to: new Int32Array(count),
    cut: [],
  };
  const columns = Math.max(1, Math.ceil(width / tile));
  const rows = Math.max(1, Math.ceil(height / tile));
  const hides = tile <= Math.max(width, height);
  // Tiles wholly covered by a face looked at already (those after it): from
  // each, the way to the nearest that is not, either way along its row (a
  // tile not covered leads to itself), with a clear one past each end.
  const stride = columns + 2;
  const ahead = Int32Array.from({ length: stride * rows }, (_, i) => i);
  const back = ahead.slice();
  const pad = CLEAR + reach;
  /** How far left and right the face reaches in each row of tiles. */
  const least = new Float64Array(rows);
  const most = new Float64Array(rows);

  // The face looked at: its box, cut to the picture, and whether that cuts it.
  let left = 0;
  let top = 0;
  let right = 0;
  let bottom = 0;
  let offPicture = false;
  // The box being made of it: its first and last tiles across, and its rows.
  let shows = false;
  let from = 0;
  let to = 0;
  let boxTop = 0;
  let boxBottom = 0;
  /** How wide the tiles `a` to `b` are, in the face's box. */
  const across = (a: number, b: number) =>
    Math.min(right, (b + 1) * tile) - Math.max(left, a * tile);
  const close = () => {
    const x = Math.max(left, from * tile);
    const width = across(from, to);
    cells.boxes.push(x, boxTop, width, boxBottom - boxTop);
    cells.cut.push(
      offPicture ||
        x > left ||
        boxTop > top ||
        x + width < right ||
        boxBottom < bottom
        ? 1
        : 0,
    );
  };

  for (let face = count - 1; face >= 0; face--) {
    cells.from[face] = cells.cut.length;
    cells.to[face] = cells.cut.length;
    const first = loops[faces[face]];
    const end = loops[faces[face + 1]];
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = first * 2; i < end * 2; i += 2) {
      const x = points[i];
      const y = points[i + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    left = Math.max(0, Math.floor(x0 - pad));
    top = Math.max(0, Math.floor(y0 - pad));
    right = Math.min(width, Math.ceil(x1 + pad));
    bottom = Math.min(height, Math.ceil(y1 + pad));
    if (!(right > left && bottom > top)) continue;
    offPicture =
      x0 - pad < 0 || y0 - pad < 0 || x1 + pad > width || y1 + pad > height;
    const firstRow = Math.floor(top / tile);
    const lastRow = Math.floor((bottom - 1) / tile);
    if (hiddenAll(firstRow, lastRow)) continue;
    for (let row = firstRow; row <= lastRow; row++) {
      least[row] = Infinity;
      most[row] = -Infinity;
    }
    for (let loop = faces[face]; loop < faces[face + 1]; loop++) {
      reachOfRows(loops[loop], loops[loop + 1], firstRow, lastRow);
    }

    // Row by row, the tiles that show from the first to the last; a row is
    // joined to the box above it, or begins its own.
    shows = false;
    for (let row = firstRow; row <= lastRow; row++) {
      if (most[row] < least[row]) continue;
      const at = row * stride + 1;
      let a = Math.floor(Math.max(left, least[row] - pad) / tile);
      let b = Math.floor(Math.min(right - 1, most[row] + pad) / tile);
      if (b < a) continue;
      a = clear(ahead, at + a) - at;
      b = clear(back, at + b) - at;
      if (b < a) continue;
      const rowTop = Math.max(top, row * tile);
      const rowBottom = Math.min(bottom, (row + 1) * tile);
      if (shows) {
        const joined =
          across(Math.min(from, a), Math.max(to, b)) * (rowBottom - boxTop);
        const apart =
          across(from, to) * (boxBottom - boxTop) +
          across(a, b) * (rowBottom - rowTop);
        if (joined - apart < join) {
          from = Math.min(from, a);
          to = Math.max(to, b);
          boxBottom = rowBottom;
          continue;
        }
        close();
      }
      shows = true;
      from = a;
      to = b;
      boxTop = rowTop;
      boxBottom = rowBottom;
    }
    if (!shows) continue;
    close();
    cells.to[face] = cells.cut.length;
    if (hides && faces[face + 1] - faces[face] === 1) {
      coverTiles(first, end, x1 - x0, y0, y1);
    }
  }
  return cells;

  /** Whether every tile the face's box is on is covered: most faces of a large object, told before their edges are followed. */
  function hiddenAll(firstRow: number, lastRow: number) {
    const a = Math.floor(left / tile);
    const b = Math.floor((right - 1) / tile);
    for (let row = firstRow; row <= lastRow; row++) {
      const at = row * stride + 1;
      if (clear(ahead, at + a) <= at + b) return false;
    }
    return true;
  }

  /** Widens `least` and `most` to how far a loop's edges reach in each row, a box's clear pixels above and below it with it. */
  function reachOfRows(
    first: number,
    end: number,
    firstRow: number,
    lastRow: number,
  ) {
    let ax = points[end * 2 - 2];
    let ay = points[end * 2 - 1];
    for (let i = first * 2; i < end * 2; i += 2) {
      const bx = points[i];
      const by = points[i + 1];
      const high = Math.min(ay, by);
      const low = Math.max(ay, by);
      const slope = by === ay ? 0 : (bx - ax) / (by - ay);
      const last = Math.min(lastRow, Math.floor((low + pad) / tile));
      for (
        let row = Math.max(firstRow, Math.floor((high - pad) / tile));
        row <= last;
        row++
      ) {
        let p = ax;
        let q = bx;
        if (by !== ay) {
          const from = Math.max(high, Math.min(low, row * tile - pad));
          const to = Math.max(high, Math.min(low, (row + 1) * tile + pad));
          p = ax + (from - ay) * slope;
          q = ax + (to - ay) * slope;
        }
        if (p < least[row]) least[row] = p;
        if (q < least[row]) least[row] = q;
        if (p > most[row]) most[row] = p;
        if (q > most[row]) most[row] = q;
      }
      ax = bx;
      ay = by;
    }
  }

  /** Marks the tiles one loop wholly covers, when it is convex: none otherwise. */
  function coverTiles(
    first: number,
    end: number,
    wide: number,
    y0: number,
    y1: number,
  ) {
    // A convex outline round a square is at least half as large as the
    // square's side times its own length: a sliver holds no tile.
    const long = Math.max(wide, y1 - y0);
    if (areaOf(points, first, end) < (tile * long) / 2) return;
    if (!isConvex(points, first, end)) return;
    const firstRow = Math.max(0, Math.floor(y0 / tile));
    const lastRow = Math.min(rows - 1, Math.floor(y1 / tile));
    for (let row = firstRow; row <= lastRow; row++) {
      // Inside a convex outline along its upper and its lower edge, a
      // tile is inside it all over.
      const upper = row * tile - INSIDE;
      const lower = Math.min(height, (row + 1) * tile) + INSIDE;
      if (upper < y0 || lower > y1) continue;
      const above = crossed(points, first, end, upper);
      const below = crossed(points, first, end, lower);
      const l = Math.max(above[0], below[0]) + INSIDE;
      const r = Math.min(above[1], below[1]) - INSIDE;
      const a = Math.max(0, Math.ceil(l / tile));
      const b = r >= width ? columns - 1 : Math.floor(r / tile) - 1;
      if (b < a) continue;
      const at = row * stride + 1;
      for (let i = clear(ahead, at + a); i <= at + b; i = clear(ahead, i + 1)) {
        ahead[i] = i + 1;
        back[i] = i - 1;
      }
    }
  }
}

/** The nearest tile not covered from `i` on, the way there shortened for the next to ask. */
function clear(way: Int32Array, i: number): number {
  let at = i;
  while (way[at] !== at) {
    way[at] = way[way[at]];
    at = way[at];
  }
  return at;
}

/** The area a loop goes round. */
function areaOf(points: Float64Array, first: number, end: number): number {
  let twice = 0;
  let ax = points[end * 2 - 2];
  let ay = points[end * 2 - 1];
  for (let i = first * 2; i < end * 2; i += 2) {
    const bx = points[i];
    const by = points[i + 1];
    twice += ax * by - bx * ay;
    ax = bx;
    ay = by;
  }
  return Math.abs(twice) / 2;
}

/** The least and the most x where an outline crosses `y`; none crossed, the most below the least. */
function crossed(
  points: Float64Array,
  first: number,
  end: number,
  y: number,
): [number, number] {
  let least = Infinity;
  let most = -Infinity;
  let ax = points[end * 2 - 2];
  let ay = points[end * 2 - 1];
  for (let i = first * 2; i < end * 2; i += 2) {
    const bx = points[i];
    const by = points[i + 1];
    if (ay <= y !== by <= y) {
      const x = ax + ((y - ay) * (bx - ax)) / (by - ay);
      if (x < least) least = x;
      if (x > most) most = x;
    }
    ax = bx;
    ay = by;
  }
  return [least, most];
}

/**
 * Whether a loop is convex: it turns one way at every corner, and goes
 * round once (down one side and up the other; a five-pointed star drawn in
 * one line turns one way too, and has a hole).
 */
export function isConvex(
  points: Float64Array,
  first: number,
  end: number,
): boolean {
  let way = 0;
  let turnsDown = 0;
  let down = 0;
  // The edge before the one looked at, one of no length passed over.
  let px = 0;
  let py = 0;
  const step = (from: number, to: number, count: boolean) => {
    const x = points[to * 2] - points[from * 2];
    const y = points[to * 2 + 1] - points[from * 2 + 1];
    if (x === 0 && y === 0) return true;
    if (count) {
      const turn = px * y - py * x;
      if (turn !== 0) {
        if (way === 0) way = Math.sign(turn);
        else if (Math.sign(turn) !== way) return false;
      }
    }
    if (y !== 0 && Math.sign(y) !== down) {
      if (count) turnsDown++;
      down = Math.sign(y);
    }
    px = x;
    py = y;
    return true;
  };
  // Once round to find the last edge and its way, then counted.
  for (let i = first; i < end; i++) {
    step(i, i + 1 < end ? i + 1 : first, false);
  }
  for (let i = first; i < end; i++) {
    if (!step(i, i + 1 < end ? i + 1 : first, true)) return false;
  }
  return way !== 0 && turnsDown <= 2;
}
