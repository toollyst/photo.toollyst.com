import type { PixelBytes } from '../render/protocol';
import {
  type Edges,
  edgesOf,
  snapped,
  type Wiring,
  wireBetween,
  wiringOf,
} from '../selection/magnetic';

/*
 * Where the way along an edge is looked for: parts of a photo's picture, as
 * large as they show, with their edges kept while the hand goes over them.
 */

type XY = { x: number; y: number };

/** A stretch of the way asked for, in the part's own pixels. */
export type WireAsk = {
  /** Where the way is by now; null: only where `to` goes. */
  from: XY | null;
  to: XY;
  /** `to` as it is, not on the strongest edge near it. */
  exact: boolean;
  /** How far from the straight line, and round `to`, an edge is looked for. */
  reach: number;
  /** Edges fainter than this % of `most` pull nothing. */
  contrast: number;
  /** The strongest edge of the whole photo. */
  most: number;
};

type Kept = { edges: Edges; wiring: Wiring; of: string };

const wiringName = (contrast: number, most: number) => `${contrast} ${most}`;

export class Wires {
  private readonly parts = new Map<number, Kept>();

  constructor(private readonly pixels: (bitmap: ImageBitmap) => PixelBytes) {}

  /** Keeps a part of a picture; the strongest edge in it. */
  take(part: number, bitmap: ImageBitmap): number {
    const { data, width, height } = this.pixels(bitmap);
    bitmap.close();
    const edges = edgesOf(data, width, height);
    this.parts.set(part, { edges, wiring: wiringOf(edges), of: '' });
    return edges.most;
  }

  forget(part: number) {
    this.parts.delete(part);
  }

  /** The way asked for, pixel by pixel, both ends with it. */
  find(
    part: number,
    { from, to, exact, reach, contrast, most }: WireAsk,
  ): XY[] {
    const kept = this.parts.get(part);
    if (!kept) throw new Error('This part of the photo is not kept.');
    const of = wiringName(contrast, most);
    if (kept.of !== of) {
      kept.wiring = wiringOf(kept.edges, contrast, most);
      kept.of = of;
    }
    const { wiring } = kept;
    const { width, height } = wiring;
    const inside = ({ x, y }: XY) => ({
      x: Math.min(width - 1, Math.max(0, Math.round(x))),
      y: Math.min(height - 1, Math.max(0, Math.round(y))),
    });
    const near = Math.max(1, reach);
    const end = exact ? inside(to) : snapped(wiring, inside(to), near);
    return from ? wireBetween(wiring, inside(from), end, near) : [end];
  }
}
