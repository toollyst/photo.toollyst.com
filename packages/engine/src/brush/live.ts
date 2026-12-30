import type { Stroke } from '../core/types';
import { type Dab, dabsSoFar } from './dabs';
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

/** The rows of `box` out of a wider piece of paint. */
function cut(from: Float32Array, of: Box, box: Box): Float32Array {
  const out = new Float32Array(box.width * box.height * 4);
  const left = Math.max(of.x, box.x);
  const right = Math.min(of.x + of.width, box.x + box.width);
  if (right <= left) return out;
  const top = Math.max(of.y, box.y);
  const bottom = Math.min(of.y + of.height, box.y + box.height);
  for (let y = top; y < bottom; y++) {
    const at = ((y - of.y) * of.width + left - of.x) * 4;
    out.set(
      from.subarray(at, at + (right - left) * 4),
      ((y - box.y) * box.width + left - box.x) * 4,
    );
  }
  return out;
}

/** Room taken ahead round what is painted, so it grows now and then, not at every move. */
const AHEAD = 256;

export class LiveStroke {
  /** The dabs laid for good, in `kept`. */
  #laid = 0;
  #kept: { box: Box; data: Float32Array } | null = null;
  /** The dabs past those, as the last piece had them, and the second tip's. */
  #loose: Box | null = null;
  #second = 0;

  constructor(
    private readonly width: number,
    private readonly height: number,
    /** As `paintedStroke`'s: what varies the dabs' chances. */
    private readonly seed = 1,
  ) {}

  /**
   * The stroke with more points to it (all of them so far): the paint of
   * the box that changed, in place of what was there; null when none did.
   */
  next(stroke: Stroke): Painted | null {
    const { width, height, seed } = this;
    const painting = paintingOf(stroke, width, height, seed);
    const { dabs, settled } = dabsSoFar(stroke, width, height, seed);
    const boxOf = (list: readonly Dab[], from: number, to = list.length) =>
      from < to
        ? dabsBox(list.slice(from, to), width, height, painting.sampled)
        : null;
    const was = this.#loose;
    let changed = round(was, boxOf(dabs, this.#laid));
    this.#loose = boxOf(dabs, settled);
    if (painting.brush.dual) {
      const second = secondStroke(stroke);
      const marks = dabsSoFar(second, width, height, seed * 31 + 5);
      const marked = dabsBox(
        marks.dabs.slice(this.#second),
        width,
        height,
        !!second.brush?.tip,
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
      const kept = this.#grown(firm);
      layDabs(kept.data, kept.box, painting, dabs, this.#laid, settled);
      this.#laid = settled;
    }
    if (!changed) return null;
    const pieceOf = (box: Box) => {
      const kept = this.#kept;
      const data = kept
        ? cut(kept.data, kept.box, box)
        : new Float32Array(box.width * box.height * 4);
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
  ): Painted {
    const reach = workedOver(painting);
    if (!reach) {
      finishPaint(data, box, painting);
      return { ...box, data };
    }
    const spread = (by: number): Box => {
      const x = Math.max(0, box.x - by);
      const y = Math.max(0, box.y - by);
      return {
        x,
        y,
        width: Math.min(this.width, box.x + box.width + by) - x,
        height: Math.min(this.height, box.y + box.height + by) - y,
      };
    };
    // What changed changes what is round it too.
    const [shown, read] = [spread(reach), spread(2 * reach)];
    const wide = pieceOf(read);
    finishPaint(wide, read, painting);
    return { ...shown, data: cut(wide, read, shown) };
  }

  #grown(to: Box) {
    const kept = this.#kept;
    const holds =
      kept &&
      to.x >= kept.box.x &&
      to.y >= kept.box.y &&
      to.x + to.width <= kept.box.x + kept.box.width &&
      to.y + to.height <= kept.box.y + kept.box.height;
    if (kept && holds) return kept;
    const all = round(kept?.box ?? null, to) ?? to;
    const x = Math.max(0, all.x - AHEAD);
    const y = Math.max(0, all.y - AHEAD);
    const box = {
      x,
      y,
      width: Math.min(this.width, all.x + all.width + AHEAD) - x,
      height: Math.min(this.height, all.y + all.height + AHEAD) - y,
    };
    const next = {
      box,
      data: kept
        ? cut(kept.data, kept.box, box)
        : new Float32Array(box.width * box.height * 4),
    };
    this.#kept = next;
    return next;
  }
}
