import type { Pixels } from '../core/palette';
import { strokeKeys } from '../render/stroke-cache';
import type { MaskAnswer, Paint } from '../selection/answers';
import type { EdgeView } from '../selection/edge';
import type { Steps } from '../selection/edging/plane';
import { seenMask } from '../selection/painted';
import { SeenPicture } from '../selection/spread/ground';
import { copyOf, type Laid, laidOf, layOn } from '../selection/spread/lay';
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
    if (this.before?.name === name) return this.before;
    // As the render worker names them, but for what the mask is of.
    const keys = strokeKeys(name.split(' ')[0], before);
    let mask = under ? under.data.slice() : null;
    before.forEach((stroke, i) => {
      const key = keys[i + 1];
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

  /** What the stroke under the hand takes, as a view shows it: on the copy it was found on (`rough`), or as it is selected. */
  seen(
    what: SpreadPaint,
    under: MaskAnswer | null,
    view: EdgeView,
  ): Uint8ClampedArray<ArrayBuffer> {
    const { strokes, mask } = this.begun(what, under);
    const taken = this.spread.take(mask, strokes, what.stroke);
    const none = () => new Uint8ClampedArray(view.width * view.height);
    if (!taken) return none();
    let laid: Laid | null;
    let pixel = 1;
    if (what.rough) {
      laid = copyOf(taken);
      pixel = taken.ground.grain.pixel;
    } else {
      laid = laidOf(taken);
      const base = what.name.split(' ')[0];
      this.keep(
        strokeKeys(base, [...strokes, what.stroke])[strokes.length + 1],
        laid,
      );
    }
    if (!laid) return none();
    const { left, top, right, bottom, data } = laid;
    const [scaleX, scaleY] = [view.scaleX * pixel, view.scaleY * pixel];
    return seenMask(
      data,
      { width: right - left, height: bottom - top },
      {
        ...view,
        scaleX,
        scaleY,
        left: view.left + left * scaleX,
        top: view.top + top * scaleY,
      },
    );
  }

  /** Makes the cells round a brush ready, so a stroke that begins there is found at once: a tile a step. */
  *ready(stroke: SpreadStroke): Steps<void> {
    const { seen } = this.spread;
    const at = tilesOf(seen, stroke);
    if (!at) return;
    const { grain, tiles } = at;
    const [mx, my] = [
      (tiles.left + tiles.right - 1) / 2,
      (tiles.top + tiles.bottom - 1) / 2,
    ];
    const all: [number, number][] = [];
    for (let ty = tiles.top; ty < tiles.bottom; ty++) {
      for (let tx = tiles.left; tx < tiles.right; tx++) {
        if (!seen.has(grain, tx, ty)) all.push([tx, ty]);
      }
    }
    // The nearest first.
    all.sort(
      ([ax, ay], [bx, by]) =>
        Math.hypot(ax - mx, ay - my) - Math.hypot(bx - mx, by - my),
    );
    for (const [tx, ty] of all) {
      seen.tile(grain, tx, ty);
      yield;
    }
  }
}
