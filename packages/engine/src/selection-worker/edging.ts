import type { PaintedEdge } from '../render/protocol';
import type { EdgeView } from '../selection/edge';
import { type MaskLevels, maskLevels } from '../selection/edge';
import { clothAt, paintCleaned, viewOfPart } from '../selection/edging/fringe';
import { SeenEdge } from '../selection/edging/seen';
import {
  type EdgeLook,
  pictureWillDo,
  type SeenPicture,
  seenAt,
} from '../selection/edging/seen-at';
import type { PaintedTile } from '../selection/edging/strokes';
import {
  type EdgePaint,
  insideSeen,
  paintSeen,
  type SeenMask,
  seenPart,
  seenWhole,
} from '../selection/edging/views';

/*
 * Selection worker only. The edges a hand refines: what each is refined on
 * (`selection/edging/seen.ts`) and its whole mask as last worked out, kept
 * here so the line round it and the views of it follow the hand without
 * asking anything of the photo.
 */

/**
 * Which mask of an edge is shown: the whole as it was last worked out, the
 * one before any refining, or as a hand has it now. `rough`: in a view of
 * larger pixels (`halved`), while the hand moves.
 */
export type EdgeShown =
  | { kind: 'whole' }
  | { kind: 'first'; invert: boolean }
  | { kind: 'look'; look: EdgeLook; rough?: boolean };

/** A mask of an edge, painted over the photo. */
export type EdgePaintJob = {
  shown: EdgeShown;
  view: EdgeView;
  as: EdgePaint;
  /** Any CSS color: what covers what is not selected. */
  color: string;
  /** How much of the old background's color its edge loses, 0–100: on white and black, of the picture handed over (`shows`). */
  fringe?: number;
  /**
   * The whole picture's, small, on the canvas under the two: what a part of
   * the photo newly on the stage is covered by. `name`: painted anew only
   * when it is another.
   */
  under: { name: string; width: number; height: number } | null;
};

/** What an edge is worked out from at one size, and what of it is there. */
type Work = {
  seen: SeenEdge;
  /** What was last worked out for a view. */
  last: { name: string; mask: SeenMask } | null;
  /** The part of the picture that shows, under a view of it. */
  cloth: SeenPicture | null;
};

type Kept = Work & {
  tiles: Map<number, PaintedTile>;
  /** The whole mask, a byte a pixel. */
  whole: Uint8Array | null;
  /** The same edge in views of larger pixels: a hand goes from one to the other and back. */
  rough: Work;
};

const workOn = (
  { first, at, width, height }: PaintedEdge & { first: Uint8Array },
  cloth: SeenPicture | null,
): Work => ({
  seen: new SeenEdge({ width, height }, first, at),
  last: null,
  cloth,
});

const isRough = (shown: EdgeShown) => shown.kind === 'look' && !!shown.rough;

export class Edging {
  private readonly edges = new Map<number, Kept>();

  /** Bytes all of them take. */
  get bytes(): number {
    let sum = 0;
    for (const kept of this.edges.values()) {
      sum += kept.seen.given + (kept.whole?.byteLength ?? 0);
      for (const { seen, cloth } of [kept, kept.rough]) {
        sum += seen.made + (cloth?.data.byteLength ?? 0);
      }
    }
    return sum;
  }

  /** Keeps an edge, or what is new of it. */
  keep(id: number, said: PaintedEdge) {
    const { first, tiles, names } = said;
    let kept = this.edges.get(id);
    if (first) {
      kept = {
        ...workOn({ ...said, first }, kept?.cloth ?? null),
        tiles: new Map(),
        whole: kept?.whole ?? null,
        rough: workOn({ ...said, first }, kept?.rough.cloth ?? null),
      };
      this.edges.set(id, kept);
    }
    if (!kept) throw new Error('This edge is not kept.');
    for (const number of kept.tiles.keys()) {
      if (!names.has(number)) kept.tiles.delete(number);
    }
    for (const [number, tile] of tiles) kept.tiles.set(number, tile);
    for (const work of [kept, kept.rough]) {
      work.seen.paints(kept.tiles);
      work.last = null;
    }
  }

  forget(id: number) {
    this.edges.delete(id);
  }

  /** The whole mask as it is worked out now; null: it is on its way. */
  whole(id: number, mask: Uint8Array | null) {
    const kept = this.edges.get(id);
    if (!kept) return;
    kept.whole = mask;
    kept.last = null;
  }

  private work(id: number, rough = false): Work | null {
    const kept = this.edges.get(id);
    return (rough ? kept?.rough : kept) ?? null;
  }

  /** The part of the picture it is found again in from now on; `rough`: in views of larger pixels. */
  looksAt(id: number, picture: SeenPicture | null, rough = false) {
    this.work(id, rough)?.seen.looksAt(picture);
  }

  /** The whole of another picture than the one that shows, straight RGBA. */
  looksAtAll(id: number, data: Uint8ClampedArray) {
    this.work(id)?.seen.looksAtAll(data);
    this.work(id, true)?.seen.looksAtAll(data);
  }

  /** The part of the picture that shows, to paint views from that change its colors. */
  shows(id: number, picture: SeenPicture | null, rough = false) {
    const work = this.work(id, rough);
    if (work) work.cloth = picture;
  }

  private mask(kept: Kept, shown: EdgeShown, view: EdgeView): SeenMask | null {
    const { seen, whole } = kept;
    if (shown.kind === 'whole') {
      return whole && seenWhole(whole, seen.size, view);
    }
    if (shown.kind === 'first') {
      const mask = seenWhole(seen.first, seen.size, view);
      if (shown.invert) {
        for (let p = 0; p < mask.data.length; p++) {
          mask.data[p] = 255 - mask.data[p];
        }
      }
      return mask;
    }
    const { look, rough } = shown;
    return seenPart(
      (rough ? kept.rough : kept).seen.mask(
        seenAt(seen.size, view, look.feather),
        look,
      ),
      seen.size,
      view,
    );
  }

  /** What a view shows of an edge; null when it isn't there. The same again is not worked out again. */
  private seen(id: number, shown: EdgeShown, view: EdgeView): SeenMask | null {
    const kept = this.edges.get(id);
    const work = this.work(id, isRough(shown));
    if (!kept || !work) return null;
    const { line: _, ...place } = view;
    const name = JSON.stringify([shown, place]);
    if (work.last?.name !== name) {
      const mask = this.mask(kept, shown, view);
      work.last = mask && { name, mask };
    }
    return work.last?.mask ?? null;
  }

  /** The line round it as a view shows it: levels of a mask of the screen's own pixels. */
  line(id: number, shown: EdgeShown, view: EdgeView): MaskLevels {
    const mask = this.seen(id, shown, view);
    if (!mask) throw new Error('This edge is not kept.');
    return maskLevels(insideSeen(mask), view.width, view.height);
  }

  /** The paint of a view of it, straight RGBA; null when it isn't there. */
  paint(
    id: number,
    {
      shown,
      view,
      as,
      fringe,
    }: Pick<EdgePaintJob, 'shown' | 'view' | 'as' | 'fringe'>,
    color: readonly [number, number, number],
  ): Uint8ClampedArray<ArrayBuffer> | null {
    const kept = this.edges.get(id);
    const cloth = this.work(id, isRough(shown))?.cloth;
    if (kept && cloth && fringe && (as === 'white' || as === 'black')) {
      const { size } = kept.seen;
      if (pictureWillDo(cloth, clothAt(size, view))) {
        const mask = this.mask(kept, shown, viewOfPart(cloth, size));
        return (
          mask &&
          paintCleaned(
            mask,
            cloth,
            size,
            view,
            as,
            fringe,
            shown.kind === 'look',
          )
        );
      }
    }
    const mask = this.seen(id, shown, view);
    return mask && paintSeen(mask, as, color);
  }

  /** The same of the whole picture, made that small; not kept as what was last asked. */
  paintAll(
    id: number,
    { shown, as, under }: EdgePaintJob,
    color: readonly [number, number, number],
  ): Uint8ClampedArray<ArrayBuffer> | null {
    const kept = this.edges.get(id);
    if (!kept || !under) return null;
    const { size } = kept.seen;
    const { width, height } = under;
    const mask = this.mask(kept, shown, {
      width,
      height,
      left: 0,
      top: 0,
      scaleX: width / size.width,
      scaleY: height / size.height,
      line: 2,
    });
    return mask && paintSeen(mask, as, color);
  }
}
