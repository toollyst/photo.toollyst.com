import type { PixelBox } from '../../retouch/pixels';

/*
 * What strokes painted on a picture, kept: the next stroke's source is
 * looked for with those before it painted, and they are the same ones as a
 * moment ago. A stroke's own is used again only while what was there where
 * it read is the very same, so it is what painting it would give. Pure.
 */

export type StrokePart = { box: PixelBox; canvas: { width: number } };

/** What one stroke did to the parts painted before it. */
export type StrokeDone<Part extends StrokePart> = {
  /** Where it read the picture, or took off it. */
  reads: PixelBox[];
  /** The parts that were there, the lowest first. */
  saw: readonly Part[];
  /** Those it took something off, as they are after it. */
  instead: ReadonlyMap<Part, Part>;
  /** What it painted. */
  made: readonly Part[];
};

/** What wasn't used for so many strokes is let go of. */
const TURNS = 200;

export const boxesMeet = (a: PixelBox, b: PixelBox): boolean =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** The parts in any of some boxes. */
export const partsIn = <Part extends StrokePart>(
  parts: readonly Part[],
  boxes: readonly PixelBox[],
): Part[] =>
  parts.filter(({ box }) => boxes.some((each) => boxesMeet(box, each)));

export class StrokesKept<Part extends StrokePart> {
  private readonly kept = new Map<
    string,
    { done: StrokeDone<Part>; used: number }[]
  >();
  private turn = 0;

  constructor(private readonly turns = TURNS) {}

  /** Another stroke is looked at: those long unused go. */
  next() {
    this.turn++;
    for (const [stroke, all] of this.kept) {
      const left = all.filter(({ used }) => this.turn - used <= this.turns);
      if (!left.length) this.kept.delete(stroke);
      else if (left.length < all.length) this.kept.set(stroke, left);
    }
  }

  /** What a stroke did on just what is there now where it read; null when it has to be painted. */
  find(stroke: string, parts: readonly Part[]): StrokeDone<Part> | null {
    const found = this.kept.get(stroke)?.find(({ done: { reads, saw } }) => {
      const now = partsIn(parts, reads);
      return (
        now.length === saw.length && now.every((each, i) => each === saw[i])
      );
    });
    if (!found) return null;
    found.used = this.turn;
    return found.done;
  }

  keep(stroke: string, done: StrokeDone<Part>) {
    const all = this.kept.get(stroke) ?? [];
    this.kept.set(stroke, [...all, { done, used: this.turn }]);
  }

  /** The pixels all it keeps has. */
  get pixels(): number {
    let sum = 0;
    for (const all of this.kept.values()) {
      for (const { done } of all) {
        for (const { box } of [...done.made, ...done.instead.values()]) {
          sum += box.width * box.height;
        }
      }
    }
    return sum;
  }
}
