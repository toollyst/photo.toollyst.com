import type { Stroke } from '../core/types';
import { type Dab, dabsSoFar } from './dabs';
import { type MixState, mixFrom, mixOn, type Pickup } from './mixer';
import {
  type Box,
  dabsBox,
  dualMarks,
  finishPaint,
  layDabs,
  type Painted,
  paintingOf,
  secondStroke,
  workedOver,
} from './paint';

/*
 * A stroke painted as it is drawn: the same paint `paintedStroke` makes of
 * all of it at once, worked out a piece at a time. The dabs that stay
 * however it goes on are laid once and kept; the few at its end, which the
 * next point still moves, are laid anew each time over them. A dual brush's
 * second tip marks what is painted already too, so there the place that
 * changed is laid from its first dab again. Pure.
 */

/** The box round two, either of which may be none. */
const round = (a: Box | null, b: Box | null): Box | null => {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

/** What of a box is in another. */
const inside = (a: Box | null, b: Box): Box | null => {
  if (!a) return null;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

/** Puts the part of a piece of paint that is in another's box there. */
function copyInto(to: Float32Array, box: Box, from: Float32Array, of: Box) {
  const both = inside(of, box);
  if (!both) return;
  const left = both.x - of.x;
  for (let y = both.y; y < both.y + both.height; y++) {
    const at = ((y - of.y) * of.width + left) * 4;
    to.set(
      from.subarray(at, at + both.width * 4),
      ((y - box.y) * box.width + both.x - box.x) * 4,
    );
  }
}

/** The rows of `box` out of a wider piece of paint. */
function cut(from: Float32Array, of: Box, box: Box): Float32Array {
  const out = new Float32Array(box.width * box.height * 4);
  copyInto(out, box, from, of);
  return out;
}

/** A brush on its way: what of its paint is another by now. */
export type Live = {
  /** The stroke with more points to it (all of them so far): the paint of the box that changed; null when none did. */
  next(stroke: Stroke): LivePiece | null;
};

/** Paint of a box of the picture: premultiplied shares, or straight bytes. */
export type LivePiece = Box & { data: Float32Array | Uint8ClampedArray };

/** What is laid for good is kept in squares this wide, taken as the stroke comes to them. */
const TILE = 256;

export class LiveStroke implements Live {
  /** The dabs laid for good, in `kept`. */
  #laid = 0;
  readonly #kept = new Map<number, { box: Box; data: Float32Array }>();
  /** The dabs past those, as the last piece had them, and the second tip's. */
  #loose: Box | null = null;
  #second = 0;

  constructor(
    private readonly width: number,
    private readonly height: number,
    /** As `paintedStroke`'s: what varies the dabs' chances. */
    private readonly seed = 1,
    /** The part of the picture that is wanted: nothing past it is painted. */
    private readonly within: Box = { x: 0, y: 0, width, height },
  ) {}

  /** The part that is wanted and `by` more each way, on the picture. */
  #round(by: number, { x, y, width, height } = this.within): Box {
    const left = Math.max(0, x - by);
    const top = Math.max(0, y - by);
    return {
      x: left,
      y: top,
      width: Math.min(this.width, x + width + by) - left,
      height: Math.min(this.height, y + height + by) - top,
    };
  }

  /**
   * The stroke with more points to it (all of them so far): the paint of
   * the box that changed, in place of what was there; null when none did.
   */
  next(stroke: Stroke): Painted | null {
    const { width, height, seed } = this;
    const painting = paintingOf(stroke, width, height, seed);
    const { dabs, settled } = dabsSoFar(stroke, width, height, seed);
    const reach = workedOver(painting);
    const room = this.#round(2 * reach);
    const boxOf = (list: readonly Dab[], from: number, to = list.length) =>
      from < to
        ? inside(
            dabsBox(list.slice(from, to), width, height, painting.sampled),
            room,
          )
        : null;
    const was = this.#loose;
    let changed = round(was, boxOf(dabs, this.#laid));
    this.#loose = boxOf(dabs, settled);
    if (painting.brush.dual) {
      const second = secondStroke(stroke);
      const marks = dabsSoFar(second, width, height, seed * 31 + 5);
      const marked = inside(
        dabsBox(
          marks.dabs.slice(this.#second),
          width,
          height,
          !!second.brush?.tip,
        ),
        room,
      );
      this.#second = marks.settled;
      this.#laid = settled;
      changed = round(changed, marked);
      if (!changed) return null;
      const data = new Float32Array(changed.width * changed.height * 4);
      layDabs(
        data,
        changed,
        painting,
        dabs,
        0,
        dabs.length,
        changed,
        dualMarks(stroke, changed, width, height, seed),
      );
      return this.#worked(data, changed, painting, (box) => {
        const wider = new Float32Array(box.width * box.height * 4);
        const dual = dualMarks(stroke, box, width, height, seed);
        layDabs(wider, box, painting, dabs, 0, dabs.length, box, dual);
        return wider;
      });
    }
    const firm = boxOf(dabs, this.#laid, settled);
    if (firm) {
      for (const { data, box } of this.#tiles(firm, true)) {
        const part = inside(box, room);
        if (part) {
          layDabs(data, box, painting, dabs, this.#laid, settled, part);
        }
      }
    }
    this.#laid = settled;
    if (!changed) return null;
    const pieceOf = (box: Box) => {
      const data = new Float32Array(box.width * box.height * 4);
      for (const tile of this.#tiles(box)) {
        copyInto(data, box, tile.data, tile.box);
      }
      layDabs(data, box, painting, dabs, settled);
      return data;
    };
    return this.#worked(pieceOf(changed), changed, painting, pieceOf);
  }

  /** A piece worked over (`finishPaint`): with what is round it, where that has a say in it. */
  #worked(
    data: Float32Array,
    box: Box,
    painting: ReturnType<typeof paintingOf>,
    pieceOf: (box: Box) => Float32Array,
  ): Painted | null {
    const reach = workedOver(painting);
    if (!reach) {
      finishPaint(data, box, painting);
      return { ...box, data };
    }
    // What changed changes what is round it too.
    const shown = inside(this.#round(reach, box), this.within);
    if (!shown) return null;
    const read = this.#round(reach, shown);
    const wide = pieceOf(read);
    finishPaint(wide, read, painting);
    return { ...shown, data: cut(wide, read, shown) };
  }

  /** The squares a box is on; those not there yet are made with `make`. */
  *#tiles(on: Box, make = false) {
    const across = Math.ceil(this.width / TILE);
    const last = (from: number, long: number) =>
      Math.floor((from + long - 1) / TILE);
    for (let j = Math.floor(on.y / TILE); j <= last(on.y, on.height); j++) {
      for (let i = Math.floor(on.x / TILE); i <= last(on.x, on.width); i++) {
        const at = j * across + i;
        let tile = this.#kept.get(at);
        if (!tile && make) {
          const box = { x: i * TILE, y: j * TILE, width: TILE, height: TILE };
          tile = { box, data: new Float32Array(TILE * TILE * 4) };
          this.#kept.set(at, tile);
        }
        if (tile) yield tile;
      }
    }
  }
}

/** The rows of a box out of straight bytes `width` pixels wide whose corner is `from`'s. */
function rowsOf(bytes: Uint8ClampedArray, from: Box, box: Box) {
  const out = new Uint8ClampedArray(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const at = ((box.y + y - from.y) * from.width + box.x - from.x) * 4;
    out.set(bytes.subarray(at, at + box.width * 4), y * box.width * 4);
  }
  return out;
}

/**
 * A mixer brush's stroke as it is drawn: its dabs read what is there wet, so
 * those that stay are mixed once, in turn, on what they left, and the few
 * past them on a copy of that. What it lays is told alone, over what it
 * reads.
 */
export class LiveMix implements Live {
  private readonly layer: Uint8ClampedArray;
  private laid = 0;
  private loose: Box | null = null;
  private state: MixState;
  /** As it is after the last of them, those that may move yet with it. */
  private ends: MixState;

  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly seed: number,
    private readonly within: Box,
    /** What it picks up from: what shows of the picture in `within`, straight bytes; null for only what it lays. */
    private readonly under: Uint8ClampedArray | null,
    carried: Pickup | null = null,
  ) {
    this.layer = new Uint8ClampedArray(within.width * within.height * 4);
    this.state = mixFrom(carried);
    this.ends = this.state;
  }

  /** What it has on it by now, for the next stroke of one that isn't cleaned. */
  get carries(): Pickup | null {
    return this.ends.pickup;
  }

  next(stroke: Stroke): LivePiece | null {
    const { width, height, seed, within, layer, under } = this;
    const { dabs, settled } = dabsSoFar(stroke, width, height, seed);
    const sampled = !!stroke.brush?.tip;
    const boxOf = (from: number, to = dabs.length) =>
      from < to
        ? inside(dabsBox(dabs.slice(from, to), width, height, sampled), within)
        : null;
    const side = Math.min(width, height);
    const changed = round(this.loose, boxOf(this.laid));
    this.loose = boxOf(settled);
    if (settled > this.laid) {
      const target = { ...within, side, layer, under };
      const some = dabs.slice(this.laid, settled);
      this.state = mixOn(target, some, stroke, this.state);
      this.laid = settled;
    }
    if (!changed) return null;
    const { loose } = this;
    if (!loose) {
      this.ends = this.state;
      return { ...changed, data: rowsOf(layer, within, changed) };
    }
    const wet = rowsOf(layer, within, loose);
    const target = {
      ...loose,
      side,
      layer: wet,
      under: under && rowsOf(under, within, loose),
    };
    this.ends = mixOn(target, dabs.slice(settled), stroke, this.state);
    const data = rowsOf(layer, within, changed);
    for (let y = 0; y < loose.height; y++) {
      const at =
        ((loose.y + y - changed.y) * changed.width + loose.x - changed.x) * 4;
      data.set(
        wet.subarray(y * loose.width * 4, (y + 1) * loose.width * 4),
        at,
      );
    }
    return { ...changed, data };
  }
}
