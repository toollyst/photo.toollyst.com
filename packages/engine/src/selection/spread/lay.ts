import type { Pixels } from '../../core/color/palette';
import type { Size } from '../../core/types';
import type { EdgeView } from '../edge';
import { seenSize, type Tile } from './cells';
import type { Taken } from './spread';
import {
  brushOf,
  CORE,
  markStroke,
  type Span,
  type SpreadStroke,
  strokeSpan,
} from './strokes';

/*
 * What a stroke took (`spread.ts`), in the picture's own pixels. Found on a
 * smaller copy, where it ends is found again on the way back up: each time
 * twice as fine, only the pixels along it, grown from both sides up to the
 * strongest edge between. Pure.
 */

/** A part of a picture, a byte a pixel: how much of each is taken. */
export type Laid = Span & { data: Uint8Array };

/** Steps an edge's strength is told apart in. */
const BUCKETS = 256;

/** The cells taken as pixels of the copy, in a box round them with room for the brush and an edge that moves. */
function onCopy({ ground, on }: Taken): Laid | null {
  const { span } = ground;
  const copy = seenSize(ground.seen.pixels, ground.grain);
  const wide = span.right - span.left;
  const all = new Uint8Array(wide * (span.bottom - span.top));
  const box = {
    left: Number.POSITIVE_INFINITY,
    top: Number.POSITIVE_INFINITY,
    right: -1,
    bottom: -1,
  };
  for (const { tile, from, left, top } of ground.each()) {
    const { width, height, count, labels } = tile;
    const taken = on.subarray(from, from + count);
    if (!taken.includes(1)) continue;
    for (let y = 0; y < height; y++) {
      const to = (top + y) * wide + left;
      let [first, last] = [-1, -1];
      for (let x = 0; x < width; x++) {
        if (!taken[labels[y * width + x]]) continue;
        all[to + x] = 1;
        if (first < 0) first = x;
        last = x;
      }
      if (first < 0) continue;
      box.left = Math.min(box.left, left + first);
      box.right = Math.max(box.right, left + last + 1);
      box.top = Math.min(box.top, top + y);
      box.bottom = Math.max(box.bottom, top + y + 1);
    }
  }
  if (box.right < 0) return null;
  const room = 2;
  const out: Span = {
    left: Math.max(0, span.left + box.left - room),
    top: Math.max(0, span.top + box.top - room),
    right: Math.min(copy.width, span.left + box.right + room),
    bottom: Math.min(copy.height, span.top + box.bottom + room),
  };
  const line = out.right - out.left;
  const data = new Uint8Array(line * (out.bottom - out.top));
  for (let y = box.top; y < box.bottom; y++) {
    const from = y * wide;
    data.set(
      all.subarray(from + box.left, from + box.right),
      (span.top + y - out.top) * line + span.left + box.left - out.left,
    );
  }
  return { ...out, data };
}

/** How strong the edge is at a pixel of a copy of the picture: by the eight round it. */
function slopes({ data, width, height }: Pixels, pixel: number) {
  const lastX = Math.ceil(width / pixel) - 1;
  const lastY = Math.ceil(height / pixel) - 1;
  const seen = new Float64Array(4);
  const read = (x: number, y: number, into: Float64Array, times: number) => {
    const u = Math.min(lastX, Math.max(0, x)) * pixel;
    const v = Math.min(lastY, Math.max(0, y)) * pixel;
    const [u1, v1] = [Math.min(width, u + pixel), Math.min(height, v + pixel)];
    const share = times / ((u1 - u) * (v1 - v));
    for (let py = v; py < v1; py++) {
      for (let px = u, at = (py * width + u) * 4; px < u1; px++, at += 4) {
        const cover = share * (data[at + 3] / 255);
        into[0] += data[at] * cover;
        into[1] += data[at + 1] * cover;
        into[2] += data[at + 2] * cover;
        into[3] += data[at + 3] * share;
      }
    }
  };
  const most = () =>
    Math.max(
      Math.abs(seen[0]),
      Math.abs(seen[1]),
      Math.abs(seen[2]),
      Math.abs(seen[3]),
    );
  return (x: number, y: number) => {
    seen.fill(0);
    for (let i = -1; i <= 1; i++) {
      const times = i ? 1 : 2;
      read(x + 1, y + i, seen, times);
      read(x - 1, y + i, seen, -times);
    }
    const across = most();
    seen.fill(0);
    for (let i = -1; i <= 1; i++) {
      const times = i ? 1 : 2;
      read(x + i, y + 1, seen, times);
      read(x + i, y - 1, seen, -times);
    }
    // 0–1020 each: as many steps as there are, the fine ones told apart.
    return Math.min(BUCKETS - 1, Math.round(Math.hypot(across, most()) / 4));
  };
}

/** The same twice as fine, `pixel` of the picture's now to one of it: where it ends is found again. */
function finer(from: Laid, picture: Pixels, pixel: number): Laid {
  const [w, h] = [from.right - from.left, from.bottom - from.top];
  const seenW = Math.ceil(picture.width / pixel);
  const seenH = Math.ceil(picture.height / pixel);
  const out: Span = {
    left: from.left * 2,
    top: from.top * 2,
    right: Math.min(seenW, from.right * 2),
    bottom: Math.min(seenH, from.bottom * 2),
  };
  const [wide, high] = [out.right - out.left, out.bottom - out.top];
  const data = new Uint8Array(wide * high);
  // 2 more where it isn't known yet: beside where it ends on the copy before.
  const ends = (x: number, y: number) => {
    const at = y * w + x;
    const is = from.data[at];
    return (
      (x > 0 && from.data[at - 1] !== is) ||
      (x + 1 < w && from.data[at + 1] !== is) ||
      (y > 0 && from.data[at - w] !== is) ||
      (y + 1 < h && from.data[at + w] !== is)
    );
  };
  const open: number[] = [];
  for (let y = 0; y < h; y++) {
    const row = 2 * y * wide;
    for (let x = 0; x < w; x++) {
      const at = y * w + x;
      const to = row + 2 * x;
      const isOpen = ends(x, y);
      const value = isOpen ? 2 | from.data[at] : from.data[at];
      if (!value) continue;
      for (let v = 0; v < 2 && 2 * y + v < high; v++) {
        for (let u = 0; u < 2 && 2 * x + u < wide; u++) {
          data[to + v * wide + u] = value;
          if (isOpen) open.push(to + v * wide + u);
        }
      }
    }
  }
  const slope = slopes(picture, pixel);
  const line: number[][] = Array.from({ length: BUCKETS }, () => []);
  const around = (p: number, go: (q: number) => void) => {
    const x = p % wide;
    if (x > 0) go(p - 1);
    if (x + 1 < wide) go(p + 1);
    if (p >= wide) go(p - wide);
    if (p + wide < data.length) go(p + wide);
  };
  // From what is known on each side in, over the flat first.
  const started = new Set<number>();
  for (const p of open) {
    around(p, (q) => {
      if (data[q] > 1 || started.has(q)) return;
      started.add(q);
      line[0].push(q);
    });
  }
  for (let bucket = 0; bucket < BUCKETS; bucket++) {
    const now = line[bucket];
    for (let i = 0; i < now.length; i++) {
      const p = now[i];
      around(p, (q) => {
        if (data[q] < 2) return;
        data[q] = data[p];
        const x = out.left + (q % wide);
        const y = out.top + Math.floor(q / wide);
        line[Math.max(bucket, slope(x, y))].push(q);
      });
    }
  }
  // What nothing known is beside stays as it was on the copy.
  for (const p of open) if (data[p] > 1) data[p] -= 2;
  return { ...out, data };
}

/** Its end a pixel soft: how much of the pixels round each is in. */
function softened({ data, ...span }: Laid): Laid {
  const wide = span.right - span.left;
  const high = span.bottom - span.top;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < high; y++) {
    // Past the box as at its end: at the picture's own edge it isn't soft.
    const row = y * wide;
    const up = y ? row - wide : row;
    const down = y + 1 < high ? row + wide : row;
    for (let x = 0; x < wide; x++) {
      const l = x ? x - 1 : 0;
      const r = x + 1 < wide ? x + 1 : x;
      const sum =
        data[up + l] +
        data[up + r] +
        data[down + l] +
        data[down + r] +
        2 * (data[up + x] + data[down + x] + data[row + l] + data[row + r]) +
        4 * data[row + x];
      out[row + x] = sum === 16 ? 255 : (sum * 255 + 8) >> 4;
    }
  }
  return { ...span, data: out };
}

/**
 * What a stroke took as a view shows it while it still goes on: a byte for
 * each of the screen's pixels, by the cell under its middle, the brush's
 * middle always in. Not yet refined to the picture's own pixels, and what it
 * costs is the screen's size.
 */
export function roughOf(
  { ground, on, stroke }: Taken,
  view: EdgeView,
): Uint8ClampedArray<ArrayBuffer> {
  const { width, height, left, top, scaleX, scaleY } = view;
  const out = new Uint8ClampedArray(width * height);
  const { grain, span, tiles, seen } = ground;
  const { side } = grain;
  const across = tiles.right - tiles.left;
  /** Which pixel of the copy, from the ground's corner, is under each along one side; −1: none. */
  const along = (
    count: number,
    start: number,
    scale: number,
    [from, to]: number[],
  ) =>
    Int32Array.from({ length: count }, (_, i) => {
      const at = Math.floor((i + 0.5 - start) / (scale * grain.pixel));
      return at >= from && at < to ? at - from : -1;
    });
  const columns = along(width, left, scaleX, [span.left, span.right]);
  const rows = along(height, top, scaleY, [span.top, span.bottom]);
  /** The tiles with anything taken, by where they are in the ground's box. */
  const all: ({ from: number } & Pick<Tile, 'labels' | 'width'>)[] = [];
  for (const { tile, index, from } of ground.each()) {
    if (on.subarray(from, from + tile.count).includes(1)) {
      all[index] = { from, labels: tile.labels, width: tile.width };
    }
  }
  /** By column, which tile along it is on (−1: none), and where in that. */
  const tileAt = columns.map((at) => (at < 0 ? -1 : Math.floor(at / side)));
  const inTile = columns.map((at) => (at < 0 ? 0 : at % side));
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    if (row < 0) continue;
    const line = Math.floor(row / side) * across;
    const down = row % side;
    const to = y * width;
    for (let x = 0; x < width; ) {
      const at = tileAt[x];
      if (at < 0) {
        x++;
        continue;
      }
      const tile = all[line + at];
      if (!tile) {
        while (x < width && tileAt[x] === at) x++;
        continue;
      }
      const { from, labels, width: wide } = tile;
      for (const cells = down * wide; x < width && tileAt[x] === at; x++) {
        if (on[from + labels[cells + inTile[x]]]) out[to + x] = 255;
      }
    }
  }
  // The stroke as it lies on the view.
  const picture = seen.pixels;
  const shown = {
    points: stroke.points.map((value, i) =>
      i % 2
        ? (value * picture.height * scaleY + top) / height
        : (value * picture.width * scaleX + left) / width,
    ),
    size: (100 * brushOf(stroke, picture) * scaleX) / Math.min(width, height),
  };
  const box = { left: 0, top: 0, right: width, bottom: height };
  markStroke(shown, view, 1, box, out, { part: CORE, value: 255 });
  return out;
}

/** What a stroke took, in the picture's own pixels, the brush's middle always in; null when nothing. */
export function laidOf(taken: Taken): Laid | null {
  const { ground, stroke } = taken;
  const picture = ground.seen.pixels;
  let laid = onCopy(taken);
  if (!laid) return null;
  for (let { pixel } = ground.grain; pixel > 1; pixel /= 2) {
    laid = finer(laid, picture, pixel / 2);
  }
  markStroke(stroke, picture, 1, laid, laid.data, { part: CORE });
  return softened(laid);
}

/**
 * What a mask of a whole picture of `size` (a byte a pixel; null, nothing)
 * takes, found for a stroke, the middle of its brush always in: as `laidOf`,
 * of what was found some other way.
 */
export function laidUnder(
  mask: Uint8Array | null,
  size: Size,
  stroke: SpreadStroke,
): Laid | null {
  const { width, height } = size;
  const went = strokeSpan(stroke, size);
  const box = {
    left: Math.max(0, Math.floor(went?.left ?? width)),
    top: Math.max(0, Math.floor(went?.top ?? height)),
    right: Math.min(width, Math.ceil(went?.right ?? 0)),
    bottom: Math.min(height, Math.ceil(went?.bottom ?? 0)),
  };
  for (let y = 0; mask && y < height; y++) {
    const row = mask.subarray(y * width, (y + 1) * width);
    const first = row.findIndex((value) => value > 0);
    if (first < 0) continue;
    let last = width - 1;
    while (!row[last]) last--;
    box.left = Math.min(box.left, first);
    box.right = Math.max(box.right, last + 1);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y + 1);
  }
  const wide = box.right - box.left;
  const high = box.bottom - box.top;
  if (wide <= 0 || high <= 0) return null;
  const core = new Uint8Array(wide * high);
  markStroke(stroke, size, 1, box, core, { part: CORE });
  const laid = softened({ ...box, data: core });
  for (let y = 0; mask && y < high; y++) {
    const from = (box.top + y) * width + box.left;
    for (let x = 0; x < wide; x++) {
      const at = y * wide + x;
      laid.data[at] = Math.max(laid.data[at], mask[from + x]);
    }
  }
  return laid;
}

/** Which way a soft edge rises at a place: how much more there is of it on the right than on the left, and below than above. */
const rises = (
  data: Uint8Array,
  at: number,
  x: number,
  y: number,
  wide: number,
  high: number,
): [across: number, down: number] => [
  data[x + 1 < wide ? at + 1 : at] - data[x ? at - 1 : at],
  data[y + 1 < high ? at + wide : at] - data[y ? at - wide : at],
];

/**
 * Lays what a stroke took on a mask of the whole picture: taken in, or away.
 * Where the soft edges of both are, they are of one edge: what lies on its
 * two sides fills it between them, so no seam is left where they meet, and
 * what lies on the same side of it takes all of it away again.
 */
export function layOn(
  mask: Uint8Array,
  { width }: { width: number },
  laid: Laid,
  erase: boolean,
) {
  const { left, top, right, bottom, data } = laid;
  const [wide, high] = [right - left, bottom - top];
  const tall = mask.length / width;
  /** Looked at before any is changed: places in the mask, and what is there then. */
  const shared: number[] = [];
  for (let y = 0, at = 0; y < high; y++) {
    let to = (y + top) * width + left;
    for (let x = 0; x < wide; x++, at++, to++) {
      const [is, value] = [mask[to], data[at]];
      if (!value || value === 255 || !is || is === 255) continue;
      const [a, b] = rises(mask, to, x + left, y + top, width, tall);
      const [u, v] = rises(data, at, x, y, wide, high);
      const same = a * u + b * v;
      if (erase ? same > 0 : same < 0) {
        shared.push(to, erase ? Math.max(0, is - value) : is + value);
      }
    }
  }
  for (let y = 0, at = 0; y < high; y++) {
    let to = (y + top) * width + left;
    for (let x = 0; x < wide; x++, at++, to++) {
      const value = data[at];
      if (!value) continue;
      mask[to] = erase
        ? Math.min(mask[to], 255 - value)
        : Math.max(mask[to], value);
    }
  }
  for (let i = 0; i < shared.length; i += 2) {
    mask[shared[i]] = Math.min(255, shared[i + 1]);
  }
}
