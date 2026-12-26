import type { Size } from '../../core/types';
import { Heap } from '../quick';
import { CHANNELS, grainOf } from './cells';
import { type Ground, type SeenPicture, tilesIn } from './ground';
import { minCut } from './min-cut';
import {
  brushOf,
  CORE,
  markStroke,
  type Span,
  type SpreadStroke,
  strokeSpan,
} from './strokes';

/*
 * Photoshop's Quick Selection: a brush rubbed over a thing selects all of
 * it, up to its edges. What is under the brush, its middle above all, says
 * which colors are the thing's; what isn't selected, which are not. Of all
 * ways to part the cells round the brush in two, the one is taken that
 * costs least: a cell costs by how much it is like the other side, more the
 * more edges there are to cross on the way to it, and parting two that meet
 * costs less the stronger the edge between them. Every cost comes from what
 * was painted: no part of the picture has one of its own. Taking away is
 * the same, of what is selected. Pure.
 */

/** How far round the box of a stroke it looks, in widths of its brush. */
const REACH = 7;
/** From this share of the way on, going farther costs more and more. */
const FAR = 0.6;
/** What it costs at the end of that way. */
const END = 8;
/** Colors this far apart (ΔE) are about half as like as the same one. */
const LIKE = 10;
/** Colors are counted together within this (ΔE). */
const BIN = 3;
/** As many colors as are told apart: the most there is of. */
const COLORS = 400;
/** What each cell on the way there costs: by the edge crossed into it, and by how unlike the thing it is. */
const EDGE = 0.01;
const UNLIKE = 1;
/** What a border costs where there is no edge. */
const BORDER = 12;
/** The colors under the brush's rim count so much of those under its middle: it may be over the edge. */
const RIM = 0.3;
/** A cell with this much of it under the brush is as it says. */
const PAINTED = 0.3;
/** What isn't selected by a stroke of the other kind counts as so much of the rest. */
const TOLD = 0.5;
/** Costs are whole numbers, this many to 1. */
const UNIT = 1000;
const LEAST = 1e-6;
/** A way that costs more leads nowhere: no cell is so like the thing (−log of `LEAST`). */
const LONGEST = 14;

/** What a stroke took: which cells round it. */
export type Taken = {
  ground: Ground;
  on: Uint8Array;
  stroke: SpreadStroke;
};

/** Where a stroke looks, in pixels of the picture. */
function windowOf(stroke: SpreadStroke, size: Size) {
  const box = strokeSpan(stroke, size);
  if (!box) return null;
  const reach = brushOf(stroke, size) * REACH;
  return {
    box,
    reach,
    all: {
      left: box.left - reach,
      top: box.top - reach,
      right: box.right + reach,
      bottom: box.bottom + reach,
    },
  };
}

/** The tiles a stroke looks at. */
export function tilesOf(seen: SeenPicture, stroke: SpreadStroke) {
  const look = windowOf(stroke, seen.pixels);
  const grain = grainOf(brushOf(stroke, seen.pixels));
  if (!look) return null;
  const tiles = tilesIn(look.all, seen.pixels, grain);
  return tiles.right > tiles.left && tiles.bottom > tiles.top
    ? { grain, tiles, look }
    : null;
}

/** How much of each cell `part` of a stroke's width went over, in pixels of the copy. */
function coverOf(
  ground: Ground,
  stroke: SpreadStroke,
  part: number,
): Float32Array | null {
  const { grain, span, seen, count } = ground;
  const box = strokeSpan(stroke, seen.pixels);
  if (!box) return null;
  const on: Span = {
    left: Math.max(span.left, Math.floor(box.left / grain.pixel)),
    top: Math.max(span.top, Math.floor(box.top / grain.pixel)),
    right: Math.min(span.right, Math.ceil(box.right / grain.pixel) + 1),
    bottom: Math.min(span.bottom, Math.ceil(box.bottom / grain.pixel) + 1),
  };
  const [wide, high] = [on.right - on.left, on.bottom - on.top];
  if (wide <= 0 || high <= 0) return null;
  const marks = new Uint8Array(wide * high);
  markStroke(stroke, seen.pixels, grain.pixel, on, marks, { part });
  const cover = new Float32Array(count);
  for (const { tile, from, left, top } of ground.each()) {
    // The tile's corner among the marks.
    const [dx, dy] = [span.left + left - on.left, span.top + top - on.top];
    const [x0, x1] = [Math.max(0, -dx), Math.min(tile.width, wide - dx)];
    const [y0, y1] = [Math.max(0, -dy), Math.min(tile.height, high - dy)];
    for (let y = y0; y < y1; y++) {
      let at = y * tile.width + x0;
      let mark = (y + dy) * wide + x0 + dx;
      for (let x = x0; x < x1; x++, at++, mark++) {
        if (marks[mark]) cover[from + tile.labels[at]]++;
      }
    }
  }
  return cover;
}

/** The cells of `cover` that are as the brush says: 1 each. */
function heldOf(cover: Float32Array, { size, count }: Ground): Uint8Array {
  const most = cover.reduce((a, b) => Math.max(a, b), 0);
  const held = new Uint8Array(count);
  if (!most) return held;
  for (let i = 0; i < count; i++) {
    const share = cover[i] / size[i];
    if (share > PAINTED || (share && cover[i] >= most / 2)) held[i] = 1;
  }
  return held;
}

/** Which cells of a ground are selected already: half of each or more. */
function selectedOf(ground: Ground, mask: Uint8Array | null): Uint8Array {
  const { grain, span, seen, count, size } = ground;
  const selected = new Uint8Array(count);
  if (!mask) return selected;
  const { width, height } = seen.pixels;
  const sums = new Float32Array(count);
  const middle = grain.pixel >> 1;
  for (const { tile, from, left, top } of ground.each()) {
    for (let y = 0; y < tile.height; y++) {
      const row =
        Math.min(height - 1, (span.top + top + y) * grain.pixel + middle) *
        width;
      for (let x = 0; x < tile.width; x++) {
        const column = Math.min(
          width - 1,
          (span.left + left + x) * grain.pixel + middle,
        );
        if (mask[row + column]) {
          sums[from + tile.labels[y * tile.width + x]] += mask[row + column];
        }
      }
    }
  }
  for (let i = 0; i < count; i++) {
    if (sums[i] >= 127.5 * size[i]) selected[i] = 1;
  }
  return selected;
}

/** Colors of a ground's cells, those about the same counted as one. */
type Palette = { of: Int32Array; count: number; mean: Float32Array };

function paletteOf({ mean, size, count }: Ground): Palette {
  const found = new Map<number, number>();
  const of = new Int32Array(count);
  const sums: number[] = [];
  const sizes: number[] = [];
  for (let i = 0; i < count; i++) {
    let key = 0;
    for (let c = 0; c < CHANNELS; c++) {
      key = key * 128 + Math.floor(mean[i * CHANNELS + c] / BIN) + 64;
    }
    let bin = found.get(key);
    if (bin === undefined) {
      bin = sizes.length;
      found.set(key, bin);
      sizes.push(0);
      for (let c = 0; c < CHANNELS; c++) sums.push(0);
    }
    of[i] = bin;
    sizes[bin] += size[i];
    for (let c = 0; c < CHANNELS; c++) {
      sums[bin * CHANNELS + c] += mean[i * CHANNELS + c] * size[i];
    }
  }
  return {
    of,
    count: sizes.length,
    mean: Float32Array.from(
      sums,
      (sum, i) => sum / sizes[Math.floor(i / CHANNELS)],
    ),
  };
}

/** How like each color those of the cells with these weights are, 0–1. */
function likeness(
  { of, count, mean }: Palette,
  weights: Float32Array,
): Float32Array {
  const sums = new Float32Array(count);
  for (let i = 0; i < weights.length; i++) sums[of[i]] += weights[i];
  let there = Array.from({ length: count }, (_, i) => i).filter((i) => sums[i]);
  if (there.length > COLORS) {
    there = there.sort((a, b) => sums[b] - sums[a] || a - b).slice(0, COLORS);
  }
  const all = there.reduce((sum, i) => sum + sums[i], 0);
  const like = new Float32Array(count);
  if (!all) return like;
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (const j of there) {
      let far = 0;
      for (let c = 0; c < CHANNELS; c++) {
        far += (mean[i * CHANNELS + c] - mean[j * CHANNELS + c]) ** 2;
      }
      sum += Math.exp(-far / (2 * LIKE * LIKE)) * sums[j];
    }
    like[i] = sum / all;
  }
  return like;
}

/** What the edges of a ground make of its borders. */
function bordersOf({ size, count, length, strength }: Ground) {
  let square = 0;
  for (const each of strength) square += each * each;
  const edge = (2 * square) / Math.max(1, strength.length) + LEAST;
  const middle = size.reduce((sum, each) => sum + each, 0) / count;
  const each = (UNIT * BORDER) / 4 / Math.sqrt(middle);
  const parting = Int32Array.from(strength, (strong, i) =>
    Math.round(each * length[i] * Math.exp(-(strong ** 2) / edge)),
  );
  return { edge, middle, parting };
}

/** What the cheapest way from those held to each cell costs: over edges, and through cells unlike the thing (`like` below 0). */
function waysFrom(
  { count, a, b, strength, start, borders }: Ground,
  held: Uint8Array,
  like: Float32Array,
  edge: number,
): Float32Array {
  const way = new Float32Array(count).fill(LONGEST);
  const heap = new Heap();
  for (let i = 0; i < count; i++) {
    if (!held[i]) continue;
    way[i] = 0;
    heap.push(i, 0);
  }
  while (heap.size) {
    const [i, so] = heap.pop();
    if (so > way[i]) continue;
    for (let k = start[i]; k < start[i + 1]; k++) {
      const border = borders[k];
      const j = a[border] === i ? b[border] : a[border];
      const step =
        (EDGE * strength[border]) / edge - UNLIKE * Math.min(0, like[j]);
      const far = Math.fround(so + step);
      if (far < way[j]) {
        way[j] = far;
        heap.push(j, far);
      }
    }
  }
  return way;
}

/**
 * The strokes of a brush, one after another, on a picture: each finds what
 * it takes on what those before it left, and is laid on that. What a stroke
 * is worked out on is kept, so one that goes on under the hand is worked
 * out again soon.
 */
export class Spread {
  /** What of the ground a stroke is on is the same as it goes on. */
  private kept: {
    ground: Ground;
    palette: Palette;
    mask: Uint8Array | null;
    selected: Uint8Array;
    before: readonly SpreadStroke[];
    /** By cell, what the last stroke before that held it did: 1 took it in, 2 away. */
    told: Uint8Array;
    /** The mean of the square of an edge's strength, twice. */
    edge: number;
    /** How large a cell is on average, and what parting two that meet costs. */
    middle: number;
    parting: Int32Array;
    /** What went between its cells the last time (`minCut`): the next is about the same. */
    flow: Int32Array;
  } | null = null;

  constructor(readonly seen: SeenPicture) {}

  private on(
    ground: Ground,
    mask: Uint8Array | null,
    before: readonly SpreadStroke[],
  ) {
    const { kept } = this;
    if (
      kept?.ground === ground &&
      kept.mask === mask &&
      kept.before === before
    ) {
      return kept;
    }
    const same = kept?.ground === ground ? kept : null;
    const told = new Uint8Array(ground.count);
    for (const stroke of before) {
      const cover = coverOf(ground, stroke, CORE);
      if (!cover) continue;
      const held = heldOf(cover, ground);
      for (let i = 0; i < held.length; i++) {
        if (held[i]) told[i] = stroke.erase ? 2 : 1;
      }
    }
    this.kept = {
      ...(same ?? bordersOf(ground)),
      ground,
      palette: same?.palette ?? paletteOf(ground),
      mask,
      selected: selectedOf(ground, mask),
      before,
      told,
      flow:
        same?.flow ??
        (kept
          ? ground.carried(kept.ground, kept.flow)
          : new Int32Array(ground.a.length)),
    };
    return this.kept;
  }

  /**
   * What a stroke takes of a picture on which `mask` (a byte a pixel; null,
   * nothing) is selected, `before` painted by the same brush. Null where it
   * isn't on the picture. Both are told apart by what they are, not what is
   * in them: a new one when that changed.
   */
  take(
    mask: Uint8Array | null,
    before: readonly SpreadStroke[],
    stroke: SpreadStroke,
  ): Taken | null {
    const at = tilesOf(this.seen, stroke);
    if (!at) return null;
    const { look } = at;
    const ground = this.seen.ground(at.grain, at.tiles);
    const cover = coverOf(ground, stroke, CORE);
    const brushed = coverOf(ground, stroke, 1);
    if (!cover || !brushed) return null;
    const { count, size, a, b } = ground;
    const { palette, selected, told, edge, middle, parting, flow } = this.on(
      ground,
      mask,
      before,
    );
    const held = heldOf(cover, ground);
    const under = heldOf(brushed, ground);
    const erase = !!stroke.erase;
    // What it may take: what isn't selected; taking away, what is.
    const mayTake = (i: number) => !!selected[i] === erase;

    const mine = new Float32Array(count);
    const rest = new Float32Array(count);
    let all = 0;
    let against = 0;
    const other = erase ? 1 : 2;
    for (let i = 0; i < count; i++) {
      mine[i] = held[i] ? brushed[i] : RIM * brushed[i];
      if (held[i]) continue;
      if (mayTake(i) && !under[i]) {
        rest[i] = size[i];
        all += size[i];
      }
      if (told[i] === other && !held[i]) against += size[i];
    }
    if (against) {
      const each = (TOLD * all) / against;
      for (let i = 0; i < count; i++) {
        if (told[i] === other && !held[i]) rest[i] += each * size[i];
      }
    }
    const likeMine = likeness(palette, mine);
    const likeRest = likeness(palette, rest);
    const like = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const bin = palette.of[i];
      like[i] =
        Math.log(likeMine[bin] + LEAST) - Math.log(likeRest[bin] + LEAST);
    }
    const way = waysFrom(ground, held, like, Math.sqrt(edge));

    const leaning = new Int32Array(count);
    const most = 1 << 28;
    for (let i = 0; i < count; i++) {
      if (held[i]) {
        leaning[i] = most;
        continue;
      }
      if (!mayTake(i)) continue;
      const out = Math.max(
        look.box.left - ground.x[i],
        ground.x[i] - look.box.right,
        look.box.top - ground.y[i],
        ground.y[i] - look.box.bottom,
      );
      const far = out / look.reach;
      if (told[i] === other || far >= 1) {
        leaning[i] = -most;
        continue;
      }
      const end = far > FAR ? END * ((far - FAR) / (1 - FAR)) ** 2 : 0;
      leaning[i] = Math.round(
        (UNIT * (like[i] - way[i] - end) * size[i]) / middle,
      );
    }
    const cost = new Int32Array(a.length);
    for (let i = 0; i < a.length; i++) {
      // What it can't take has no say in where it ends.
      const both =
        (held[a[i]] || mayTake(a[i])) && (held[b[i]] || mayTake(b[i]));
      if (both) cost[i] = parting[i];
    }
    const on = minCut(leaning, ground.arcs, cost, flow);
    return { ground, on, stroke };
  }
}
