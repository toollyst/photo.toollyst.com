import type { Way } from './hand-stroke';

/** How far the brush trails the hand at the most steadying, in CSS px. */
const TRAILS = 60;

/**
 * A hand's way with its shaking taken out: the brush trails the hand, closer
 * the farther that goes, as if pulled on a cord. How far is told by the way
 * alone, not by how fast it was gone or how often it was heard of. Given the
 * way as it grows, it goes on from where it was; `done`: it goes all the way
 * to where the hand is.
 */
export class SteadyHand {
  private readonly out: Way;
  private read = 0;
  /** Where the hand was, last. */
  private hand = { x: 0, y: 0 };

  /** `steady` 0–100; `scale`: pixels of the photo to a CSS px. */
  constructor(
    private readonly steady: number,
    private readonly scale: number,
  ) {
    this.out = { points: [], pressed: null, leans: null };
  }

  follow(way: Way, done = false): Way {
    if (this.steady <= 0) return way;
    const { out } = this;
    const reach = (this.steady / 100) * TRAILS * this.scale;
    if (way.pressed) out.pressed ??= [];
    if (way.leans) out.leans ??= [];
    const add = (point: { x: number; y: number }, i: number) => {
      out.points.push(point);
      out.pressed?.push(way.pressed?.[i] ?? 1);
      out.leans?.push(way.leans?.[i] ?? { x: 0, y: 0 });
    };
    for (; this.read < way.points.length; this.read++) {
      const at = way.points[this.read];
      const last = out.points.at(-1);
      if (last) {
        const gone = Math.hypot(at.x - this.hand.x, at.y - this.hand.y);
        const share = 1 - Math.exp(-gone / reach);
        add(
          {
            x: last.x + (at.x - last.x) * share,
            y: last.y + (at.y - last.y) * share,
          },
          this.read,
        );
      } else add(at, this.read);
      this.hand = at;
    }
    const last = out.points.at(-1);
    const end = way.points.at(-1);
    if (!done || !last || !end) return out;
    // Where it never went ahead of the hand, one more point ends it there.
    if (last.x !== end.x || last.y !== end.y) add(end, way.points.length - 1);
    return out;
  }
}
