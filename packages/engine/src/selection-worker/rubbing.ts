import type { Pixels } from '../core/color/palette';
import { strokeKeys } from '../render/strokes/stroke-cache';
import type { MaskAnswer, Paint } from '../selection/answers';
import type { EdgeView } from '../selection/edge';
import type { Steps } from '../selection/edging/plane';
import { seenMask } from '../selection/painted';
import type { Grain } from '../selection/spread/cells';
import { SeenPicture, tilesIn } from '../selection/spread/ground';
import { type Laid, laidOf, layOn, roughOf } from '../selection/spread/lay';
import { Spread, tilesOf } from '../selection/spread/spread';
import type { SpreadStroke } from '../selection/spread/strokes';

/*
 * What a brush that selects would take, as it is rubbed over a picture: the
 * stroke under the hand found (`selection/spread`) by what the render
 * worker finds it by once it is let go of, on what is selected before it.
 * Plain arithmetic.
 */

export type SpreadPaint = Extract<Paint, { kind: 'spread' }>;

/** What strokes took that are kept, the last ones: an undo or two finds them. */
const KEPT = 12;

export class Rubbing {
  private readonly spread: Spread;
  private readonly laid = new Map<string, Laid | null>();
  /** What is selected before the stroke under the hand: the same while that goes on. */
  private before: {
    name: string;
    strokes: readonly SpreadStroke[];
    keys: string[];
    mask: Uint8Array | null;
  } | null = null;

  constructor(private readonly picture: Pixels) {
    this.spread = new Spread(new SeenPicture(picture));
  }

  /** Bytes taken, but for the picture. */
  get bytes(): number {
    let bytes = this.spread.seen.bytes + (this.before?.mask?.length ?? 0);
    for (const each of this.laid.values()) bytes += each?.data.length ?? 0;
    return bytes;
  }

  private keep(key: string, laid: Laid | null) {
    this.laid.delete(key);
    this.laid.set(key, laid);
    if (this.laid.size > KEPT) {
      const [first] = this.laid.keys();
      this.laid.delete(first);
    }
  }

  /** What is selected as a stroke begins: `under` with those painted on it. */
  private begun(
    { name, before }: SpreadPaint,
    under: MaskAnswer | null,
  ): NonNullable<Rubbing['before']> {
    const { before: last } = this;
    if (last?.name === name) return last;
    // As the render worker names them, but for what the mask is of.
    const keys = strokeKeys(name.split(' ')[0], before);
    // They go on from those it was for: only what is new is laid on that.
    const so = last && last.keys.length <= keys.length ? last.keys.length : 0;
    const goesOn = so > 0 && last?.keys[so - 1] === keys[so - 1];
    let mask = goesOn ? last.mask : under ? under.data.slice() : null;
    this.before = null;
    before.forEach((stroke, i) => {
      const key = keys[i + 1];
      if (goesOn && i + 1 < so) return;
      let laid = this.laid.get(key);
      if (laid === undefined) {
        const taken = this.spread.take(mask, before.slice(0, i), stroke);
        laid = taken && laidOf(taken);
      }
      this.keep(key, laid);
      if (!laid) return;
      mask ??= new Uint8Array(this.picture.width * this.picture.height);
      layOn(mask, this.picture, laid, !!stroke.erase);
    });
    this.before = { name, strokes: before, keys, mask };
    return this.before;
  }

  /** What a stroke takes, in the picture's pixels: as it is selected once let go of. */
  laidBy(what: SpreadPaint, under: MaskAnswer | null): Laid | null {
    const { strokes, mask } = this.begun(what, under);
    const key = strokeKeys(what.name.split(' ')[0], [...strokes, what.stroke])[
      strokes.length + 1
    ];
    let laid = this.laid.get(key);
    if (laid === undefined) {
      const taken = this.spread.take(mask, strokes, what.stroke);
      laid = taken && laidOf(taken);
    }
    this.keep(key, laid);
    return laid;
  }

  /** What the stroke under the hand takes, as a view shows it: by the cells it was found by (`rough`), or as it is selected. */
  seen(
    what: SpreadPaint,
    under: MaskAnswer | null,
    view: EdgeView,
  ): Uint8ClampedArray<ArrayBuffer> {
    const none = () => new Uint8ClampedArray(view.width * view.height);
    if (what.rough) {
      const { strokes, mask } = this.begun(what, under);
      const taken = this.spread.take(mask, strokes, what.stroke);
      return taken ? roughOf(taken, view) : none();
    }
    const laid = this.laidBy(what, under);
    if (!laid) return none();
    const { left, top, right, bottom, data } = laid;
    return seenMask(
      data,
      { width: right - left, height: bottom - top },
      {
        ...view,
        left: view.left + left * view.scaleX,
        top: view.top + top * view.scaleY,
      },
    );
  }

  /** The next tile to make for a stroke, or one that goes on from it: the nearest to it not made yet; null when all are. */
  private missing(stroke: SpreadStroke) {
    const { seen } = this.spread;
    const at = tilesOf(seen, stroke);
    if (!at) return null;
    const { grain, look } = at;
    // One more on each side: where a hand that goes on gets next.
    const step = grain.pixel * grain.side;
    const { left, top, right, bottom } = tilesIn(
      {
        left: look.all.left - step,
        top: look.all.top - step,
        right: look.all.right + step,
        bottom: look.all.bottom + step,
      },
      seen.pixels,
      grain,
    );
    // The nearest to where the hand is now.
    const { points } = stroke;
    const x = points[points.length - 2] * seen.pixels.width;
    const y = points[points.length - 1] * seen.pixels.height;
    let next: { grain: Grain; tx: number; ty: number } | null = null;
    let least = Number.POSITIVE_INFINITY;
    for (let ty = top; ty < bottom; ty++) {
      for (let tx = left; tx < right; tx++) {
        const far = Math.hypot((tx + 0.5) * step - x, (ty + 0.5) * step - y);
        if (far >= least || seen.has(grain, tx, ty)) continue;
        least = far;
        next = { grain, tx, ty };
      }
    }
    return next;
  }

  /**
   * Makes the cells round a stroke ready, and those it comes to next, so it
   * is found at once, in steps of a few ms. `stroke` is asked between two
   * tiles: the hand is somewhere else by then.
   */
  *ready(stroke: () => SpreadStroke): Steps<void> {
    const { seen } = this.spread;
    for (;;) {
      const next = this.missing(stroke());
      if (!next) return;
      const { grain, tx, ty } = next;
      yield* seen.ahead(grain, tx, ty);
      yield;
      // And where it meets those there are.
      seen.meet(grain, tx, ty);
      if (tx) seen.meet(grain, tx - 1, ty);
      if (ty) seen.meet(grain, tx, ty - 1);
      yield;
    }
  }
}
