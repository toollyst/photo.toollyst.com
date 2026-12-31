import type { PaintedEdge } from '../render/protocol';
import type { EdgeView } from '../selection/edge';
import { HALVINGS, type MaskLevels, maskLevels } from '../selection/edge';
import { softened } from '../selection/edging/edged';
import { clothAt, paintCleaned, viewOfPart } from '../selection/edging/fringe';
import type { PhotoNoise } from '../selection/edging/noise';
import { finish, type Steps } from '../selection/edging/plane';
import { SeenEdge } from '../selection/edging/seen';
import {
  type EdgeLook,
  pictureWillDo,
  type SeenAt,
  type SeenPicture,
  seenAt,
  seenOver,
} from '../selection/edging/seen-at';
import type { PaintedTile } from '../selection/edging/strokes';
import {
  type EdgePaint,
  insideSeen,
  paintSeen,
  type SeenMask,
  seenPart,
  seenWhole,
  showsAll,
  wholeView,
} from '../selection/edging/views';

/*
 * Selection worker only. The edges a hand refines: what each is refined on
 * (`selection/edging/seen.ts`) and its whole mask as last worked out, kept
 * here so the line round it and the views of it follow the hand without
 * asking anything of the photo. They come as steps, taken one after another
 * while the hand moves and with room between once it rests (`serve.ts`):
 * what an edge is worked out from is to stay as it is until the last.
 */

/**
 * Which mask of an edge is shown: the whole as it was last worked out, the
 * one before any refining, or as a hand has it now. `times`: how often the
 * view's pixels were halved for it (`halved`, `HALVINGS` at most), while
 * the hand moves. `bare`: of the mask before its hair was found (`bare`),
 * once that is here.
 */
export type EdgeShown =
  | { kind: 'whole' }
  | { kind: 'first'; invert: boolean }
  | { kind: 'look'; look: EdgeLook; times?: number; bare?: true };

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
   * when it is another, and of an edge under a hand only when nothing
   * painted this way is there yet.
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

type Kept = {
  tiles: Map<number, PaintedTile>;
  /** The whole mask, a byte a pixel. */
  whole: Uint8Array | null;
  /** What it was before its hair was found, when it was. */
  bare: SeenEdge | null;
  /** By how often the pixels of its views are halved: a hand goes from one to another and back. */
  works: Work[];
};

/** What an edge is worked out from on another mask than `before`: whoever handed over its pictures goes by them being here. */
function workOn(
  { first, at, width, height }: PaintedEdge & { first: Uint8Array },
  before: Work | undefined,
): Work {
  const seen = new SeenEdge({ width, height }, first, at);
  if (before) seen.looksAs(before.seen);
  return { seen, last: null, cloth: before?.cloth ?? null };
}

const timesOf = (shown: EdgeShown) =>
  shown.kind === 'look' ? (shown.times ?? 0) : 0;

export class Edging {
  private readonly edges = new Map<number, Kept>();

  /** Bytes all of them take. */
  get bytes(): number {
    let sum = 0;
    for (const kept of this.edges.values()) {
      sum += kept.works[0].seen.given + (kept.whole?.byteLength ?? 0);
      sum += kept.bare ? kept.bare.given + kept.bare.made : 0;
      for (const { seen, cloth } of kept.works) {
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
      const before = kept;
      kept = {
        tiles: new Map(),
        whole: before?.whole ?? null,
        bare: null,
        works: Array.from({ length: HALVINGS + 1 }, (_, times) =>
          workOn({ ...said, first }, before?.works[times]),
        ),
      };
      this.edges.set(id, kept);
    }
    if (!kept) throw new Error('This edge is not kept.');
    for (const number of kept.tiles.keys()) {
      if (!names.has(number)) kept.tiles.delete(number);
    }
    for (const [number, tile] of tiles) kept.tiles.set(number, tile);
    for (const work of kept.works) {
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
    kept.works[0].last = null;
  }

  /** What it was before its hair was found (`EdgeShown.bare`). */
  bare(id: number, mask: Uint8Array) {
    const kept = this.edges.get(id);
    if (!kept) return;
    kept.bare = new SeenEdge(kept.works[0].seen.size, mask, { x: 0, y: 0 });
    for (const work of kept.works) work.last = null;
  }

  /** The part of the picture it is found again in from now on; `times`: in views halved that often. */
  looksAt(id: number, picture: SeenPicture | null, times = 0) {
    this.edges.get(id)?.works[times].seen.looksAt(picture);
  }

  /** The whole of another picture than the one that shows, straight RGBA. */
  looksAtAll(id: number, data: Uint8ClampedArray) {
    for (const { seen } of this.edges.get(id)?.works ?? []) {
      seen.looksAtAll(data);
    }
  }

  /** How much of the picture it is found again in is only noise, from now on. */
  noisy(id: number, noise: PhotoNoise) {
    for (const work of this.edges.get(id)?.works ?? []) {
      work.seen.noisy(noise);
      work.last = null;
    }
  }

  /** The part of the picture that shows, to paint views from that change its colors. */
  shows(id: number, picture: SeenPicture | null, times = 0) {
    const work = this.edges.get(id)?.works[times];
    if (work) work.cloth = picture;
  }

  /** `part`: not as the view shows it but as that part of the picture is, which shows in it. */
  private *mask(
    kept: Kept,
    shown: EdgeShown,
    view: EdgeView,
    part: SeenAt | null = null,
  ): Steps<SeenMask | null> {
    const { whole, works, bare } = kept;
    const own = works[timesOf(shown)].seen;
    const seen = shown.kind === 'look' && shown.bare && bare ? bare : own;
    const to = part ? viewOfPart(part, seen.size) : view;
    if (shown.kind === 'whole') {
      return whole && seenWhole(whole, seen.size, to);
    }
    if (shown.kind === 'first') {
      const mask = seenWhole(seen.first, seen.size, to);
      if (shown.invert) {
        for (let p = 0; p < mask.data.length; p++) {
          mask.data[p] = 255 - mask.data[p];
        }
      }
      return mask;
    }
    const { look } = shown;
    const at = seenAt(seen.size, view, look.feather);
    const made = yield* seen.steps(
      part ? seenOver(at, part) : at,
      look,
      timesOf(shown) > 0,
    );
    yield;
    const mask = seenPart(made, seen.size, to);
    yield;
    return mask;
  }

  /** What a view shows of an edge; null when it isn't there. The same again is not worked out again. */
  private *seen(
    id: number,
    shown: EdgeShown,
    view: EdgeView,
  ): Steps<SeenMask | null> {
    const kept = this.edges.get(id);
    if (!kept) return null;
    const work = kept.works[timesOf(shown)];
    const { line: _, ...place } = view;
    const name = JSON.stringify([shown, place]);
    if (work.last?.name !== name) {
      const mask = yield* this.mask(kept, shown, view);
      work.last = mask && { name, mask };
    }
    return work.last?.mask ?? null;
  }

  /** The line round it as a view shows it: levels of a mask of the screen's own pixels. */
  *line(id: number, shown: EdgeShown, view: EdgeView): Steps<MaskLevels> {
    const mask = yield* this.seen(id, shown, view);
    if (!mask) throw new Error('This edge is not kept.');
    yield;
    return maskLevels(insideSeen(mask), view.width, view.height);
  }

  /** Whether a view shows all of its picture. */
  showsAll(id: number, view: EdgeView): boolean {
    const size = this.edges.get(id)?.works[0].seen.size;
    return !!size && showsAll(size, view);
  }

  /** The paint of a view of it, straight RGBA; null when it isn't there. */
  *paint(
    id: number,
    {
      shown,
      view,
      as,
      fringe,
    }: Pick<EdgePaintJob, 'shown' | 'view' | 'as' | 'fringe'>,
    color: readonly [number, number, number],
  ): Steps<Uint8ClampedArray<ArrayBuffer> | null> {
    const kept = this.edges.get(id);
    if (!kept) return null;
    const work = kept.works[timesOf(shown)];
    if (work.cloth && fringe && (as === 'white' || as === 'black')) {
      const { cloth, seen } = work;
      const { size } = seen;
      if (pictureWillDo(cloth, clothAt(size, view))) {
        const mask = yield* this.mask(kept, shown, view, cloth);
        return (
          mask &&
          (yield* paintCleaned(
            mask,
            cloth,
            size,
            view,
            as,
            fringe,
            shown.kind === 'look',
          ))
        );
      }
    }
    const mask = yield* this.seen(id, shown, view);
    return mask && paintSeen(mask, as, color);
  }

  /**
   * The same of the whole picture, made that small; not kept as what was
   * last asked. An edge under a hand is known where the stage shows it
   * alone: it is as it was before any refining, as soft as it is.
   */
  paintAll(
    id: number,
    { shown, as, under }: EdgePaintJob,
    color: readonly [number, number, number],
  ): Uint8ClampedArray<ArrayBuffer> | null {
    const kept = this.edges.get(id);
    if (!kept || !under) return null;
    const { size, first } = kept.works[0].seen;
    const { width, height } = under;
    const view = wholeView(size, under);
    if (shown.kind !== 'look') {
      const mask = finish(this.mask(kept, shown, view));
      return mask && paintSeen(mask, as, color);
    }
    const { feather, invert } = shown.look;
    const { data } = seenWhole(first, size, view);
    const of = { width, height };
    const small = { data, x: 0, y: 0, ...of, of };
    const soft = finish(softened(small, feather * view.scaleX, invert));
    return paintSeen({ data: soft as Uint8Array<ArrayBuffer> }, as, color);
  }
}
