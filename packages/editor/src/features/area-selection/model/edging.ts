import {
  askNoise,
  beforeEdge,
  edgeGround,
  edgeKept,
  edgePicture,
  hairNow,
  type PhotoDocument,
} from '@photo/doc';
import {
  type Area,
  type AreaDraw,
  clothAt,
  type EdgeLook,
  type EdgePaintJob,
  type EdgeShown,
  type EdgeStroke,
  type EdgeView,
  edgeInPixels,
  featherInPixels,
  HALVINGS,
  halved,
  isAreaAlone,
  type KeptEdge,
  type PaintSurface,
  pictureFor,
  pictureWillDo,
  renderEngine,
  type SeenAt,
  type SelectionMask,
  type Size,
  seenAt,
  seenOver,
  stableStringify,
} from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import {
  areaAnswer,
  areaBytes,
  areaEdge,
  layerFrame,
  type Photo,
  photoSize,
  usePhotoStore,
} from '../../../entities/photo';
import { useModelsHere } from '../../../shared/models';
import { useTools } from '../../../shared/tools';
import { comes, selectionKept } from './coming';
import { madeOf, modelsHere } from './made-of';
import { aimedAt, useMaskHold } from './mask-hold';
import { shownFrameOf } from './shown-picture';

/*
 * The edge of what is selected as a hand refines it. What it is refined on
 * is kept by a selection worker for as long as the values of the edge are
 * at hand on the screen (`keepEdge`), so the line round it and the views of
 * it are worked out there, for what the stage shows, at each move; the
 * whole of it is asked of the render worker once the hand rests
 * (`masks.ts`). What was painted is as the whole last found it, and strokes
 * since are found for the stage alone until it is there.
 */

type EdgeHand = {
  /** The photo whose edge a hand is on: a value dragged, a stroke painted. Its whole mask waits for it to rest. */
  on: string | null;
  /** The stroke being painted, by photo: no edit yet. */
  stroke: { photoId: string; stroke: EdgeStroke } | null;
  /** By photo: the edge kept for it, once it is there. Another each time something new of it is. */
  kept: Readonly<Record<string, KeptEdge | undefined>>;
  /** Strokes of the whole being found again, of how many, by photo. */
  finding: Readonly<Record<string, { found: number; of: number } | undefined>>;
};

export const useEdgeHand = create<EdgeHand>(() => ({
  on: null,
  stroke: null,
  kept: {},
  finding: {},
}));

/** A hand is on the edge of what a photo has selected, or lets go of it. */
export function handOnEdge(photoId: string | null) {
  if (useEdgeHand.getState().on !== photoId) {
    useEdgeHand.setState({ on: photoId });
  }
}

/** The stroke being painted on a photo's edge, as far as it goes by now; null: none is. */
export const strokeOnEdge = (stroke: EdgeHand['stroke']) =>
  useEdgeHand.setState({ stroke });

/** More strokes than this not found yet are waited for: the stage would take as long. */
const MOST_PENDING = 12;

const same = (a: EdgeStroke, b: EdgeStroke) =>
  a === b ||
  (a.brush === b.brush &&
    a.size === b.size &&
    a.points.length === b.points.length &&
    a.points.every((value, i) => value === b.points[i]));

/** The strokes after those that are on it already; none while there are too many to find here. */
function since(all: readonly EdgeStroke[], laid: readonly EdgeStroke[]) {
  let known = 0;
  while (
    known < laid.length &&
    known < all.length &&
    same(laid[known], all[known])
  ) {
    known++;
  }
  const rest = all.slice(known);
  return rest.length > MOST_PENDING ? [] : rest;
}

type Document = Pick<PhotoDocument, 'steps' | 'groups' | 'area'>;

/** What an edge is refined on: the selection before it, whichever way round. */
const firstOf = (area: Area): Area => ({ ...edgeGround(area), invert: false });

/** What an edge is refined on, by name: another, and it is kept anew. */
function firstName(photo: Document, area: Area, frame: Size) {
  const { corner } = edgeKept(area) ?? {};
  return `${madeOf(photo, firstOf(area), frame)} ${stableStringify(corner ?? null)}`;
}

/** The part of a picture at hand where an edge is worked out, and which picture it is of. */
type AtHand = { at: SeenAt | null; of: string };
/** While a hand moves, an edge worked out slower than this (ms) goes on in larger pixels, and one as fast as that in smaller ones again. */
const SLOW = 45;
/** How often the screen's pixels are halved while a hand moves: as many as kept up with it, on whichever photo it was last. Before any, the most: the first move shows soonest. */
let pace = HALVINGS;

/** The edge of a photo's selection, kept while something on the screen refines it. */
class EdgeHold {
  /** How many keep it. */
  users = 0;
  /** How many of them show views of its whole mask. */
  viewers = 0;
  edge: KeptEdge | null = null;
  /** What it is refined on. */
  private first: string | null = null;
  /** The strokes on it by now. */
  laid: readonly EdgeStroke[] = [];
  private asking: Promise<void> | null = null;
  /** The part of its picture at hand there, by how often a view's pixels are halved. */
  private seen: (AtHand | null)[] = [];
  private reading: Promise<void> | null = null;
  /** The part of the photo that shows at hand there, by the same. */
  private cloth: (AtHand | null)[] = [];
  /** The picture whose noise is known there, or on its way. */
  private noisy: string | null = null;
  /** The edge whose mask before its hair was found is there, or on its way. */
  private bare: string | null = null;
  /** What is worked out ahead of a hand, until one is there. */
  private ahead: AbortController | null = null;
  /** The hand stood still last, so what it does next is to show soonest. */
  private still = false;
  private closed = false;
  private readonly stops: (() => void)[];

  constructor(readonly photoId: string) {
    const { selections } = renderEngine;
    this.stops = [
      usePhotoStore.subscribe((state, before) => {
        if (
          state.photos[photoId] !== before.photos[photoId] ||
          state.computing[photoId] !== before.computing[photoId]
        ) {
          // Once the edit is all in: only then does the photo say that it is
          // being computed, and its picture goes before its edge.
          queueMicrotask(() => void this.look());
        }
      }),
      useTools.subscribe((state, before) => {
        if (state.following !== before.following) void this.look();
      }),
      useModelsHere.subscribe(() => void this.look()),
      useMaskHold.subscribe(() => void this.look()),
      selections.whenPaintLost(() => {
        this.lose();
        void this.look();
      }),
    ];
    void this.look();
  }

  close() {
    this.closed = true;
    this.ahead?.abort();
    for (const stop of this.stops) stop();
    if (this.edge) renderEngine.selections.letEdgeGo(this.edge);
    this.lose();
  }

  private lose() {
    this.edge = null;
    this.first = null;
    this.laid = [];
    this.seen = [];
    this.cloth = [];
    this.noisy = null;
    this.bare = null;
    this.tell();
  }

  private tell() {
    const { photoId, edge } = this;
    if (useEdgeHand.getState().kept[photoId] === (edge ?? undefined)) return;
    useEdgeHand.setState(({ kept }) => ({
      kept: { ...kept, [photoId]: edge ?? undefined },
    }));
  }

  /** Whether what is kept is what this selection is refined on. */
  fits(photo: Document, area: Area, frame: Size) {
    return !!this.edge && this.first === firstName(photo, area, frame);
  }

  /**
   * Has how much of the picture its edge is found again in is only noise
   * known there, read ahead of the hand that will need it. Until it is, the
   * edge shows by the noise of the one before, or as if there were none;
   * its whole mask waits for it by itself.
   */
  private hears(photo: Photo) {
    const { edge } = this;
    if (!edge) return;
    if (!this.viewers && !edgeKept(photo.area as Area)?.radius) return;
    const other = edgePicture(photo);
    const of = `${edge.id} ${other ? stableStringify(other.look) : shownName(photo)}`;
    if (of === this.noisy) return;
    this.noisy = of;
    areaAnswer(this.photoId, askNoise(photo, photoSize(photo))).then(
      (said) => {
        const { edge: now } = this;
        if (this.closed || this.noisy !== of || !now) return;
        if (said.kind !== 'noise') return;
        this.edge = renderEngine.selections.edgeNoise(now, said.noise);
        this.tell();
      },
      (error: unknown) => {
        // The photo isn't drawn yet, or changed meanwhile: asked again then.
        console.warn(error);
        if (this.noisy === of) this.noisy = null;
      },
    );
  }

  /** Has what it was before its hair was found there too, for a look back at it. */
  private looksBack(photo: Photo) {
    const { edge } = this;
    const { area } = photo;
    if (!edge || !area || !this.viewers || !hairNow(area)) return;
    const of = `${edge.id} ${this.first}`;
    if (of === this.bare) return;
    this.bare = of;
    const first: Area = { ...beforeEdge(area), invert: false };
    areaBytes(this.photoId, { ...photo, area: first }, { of: 'bare' }).then(
      (mask) => {
        const { edge: now } = this;
        if (this.closed || this.bare !== of || !now) return;
        this.edge = renderEngine.selections.edgeBare(now, mask);
        this.tell();
      },
      (error: unknown) => {
        console.warn(error);
        if (this.bare === of) this.bare = null;
      },
    );
  }

  /** Keeps what is refined now, unless it is kept, or its photo still changes; once it is there. */
  look(): Promise<void> {
    if (this.asking) return this.asking.then(() => this.look());
    const { computing } = usePhotoStore.getState();
    const photo = aimedAt(this.photoId);
    const area = photo?.area;
    if (this.closed || !photo || !area) return Promise.resolve();
    // Drawn as it was before a crop, to go with it: found on that, not anew.
    if (comes(this.photoId)) {
      return selectionKept(this.photoId).then(() => this.look());
    }
    const frame = layerFrame(photo);
    const first = firstName(photo, area, frame);
    const moves = computing[this.photoId] || useTools.getState().following;
    if (this.edge && first === this.first) {
      if (!moves) {
        this.hears(photo);
        this.looksBack(photo);
      }
      return Promise.resolve();
    }
    if (!isAreaAlone(area) && moves) return Promise.resolve();
    // Not downloaded only to refine it: its line isn't there either.
    if (!modelsHere(area)) return Promise.resolve();
    return this.ask(photo, area, frame, first);
  }

  /** What of it is new since: its strokes, once the whole has them. */
  async refresh(area: Area) {
    const strokes = edgeKept(area)?.strokes ?? [];
    if (!this.edge || (!strokes.length && !this.laid.length)) return;
    if (this.asking) await this.asking;
    const photo = aimedAt(this.photoId);
    if (this.closed || !this.edge || photo?.area !== area) return;
    const frame = layerFrame(photo);
    if (!this.fits(photo, area, frame)) return;
    await this.ask(photo, area, frame, this.first as string);
  }

  private ask(
    photo: Photo,
    area: Area,
    frame: Size,
    first: string,
  ): Promise<void> {
    const { selections } = renderEngine;
    const now = this.edge ?? undefined;
    const strokes = edgeKept(area)?.strokes ?? [];
    const kept = async () => {
      if (isAreaAlone(area)) {
        return selections.outlineEdge(area as AreaDraw, frame, now);
      }
      const said = await areaEdge(this.photoId, { ...photo, area }, now?.known);
      return selections.keepEdge(said, now);
    };
    const asking = kept().then(
      (edge) => {
        if (this.closed) return selections.letEdgeGo(edge);
        if (this.first !== first) this.seen = [];
        this.edge = edge;
        this.first = first;
        this.laid = strokes.slice(0, edge.laid);
        this.tell();
        // Its noise is asked for with it, unless its photo still changes.
        void this.look();
      },
      (error: unknown) => {
        // Its line is the whole's then, as before a hand was on it.
        console.warn(error);
      },
    );
    this.asking = asking.finally(() => {
      this.asking = null;
    });
    return this.asking;
  }

  /** How often the screen's pixels are halved for it now; `rested`: the hand stands still, so not at all; for its next move once more, which waits for what that left under way. */
  times(rested: boolean): number {
    if (!this.handOn) return 0;
    if (rested) this.still = true;
    return rested ? 0 : Math.min(HALVINGS, pace + (this.still ? 1 : 0));
  }

  private get handOn(): boolean {
    const { on, stroke } = useEdgeHand.getState();
    return on === this.photoId || stroke?.photoId === this.photoId;
  }

  /** Works on it in pixels halved that often, and goes by how long that took from then on. */
  async paced<T>(
    times: number,
    rested: boolean,
    work: () => Promise<T>,
  ): Promise<T> {
    const from = performance.now();
    const made = await work();
    const ms = performance.now() - from;
    // Only what a hand waited for says how it keeps up.
    if (!this.handOn || rested) return made;
    this.still = false;
    if (times !== pace) return made;
    if (ms > SLOW) pace = Math.min(HALVINGS, times + 1);
    // In pixels half as wide it takes up to four times as long.
    else if (ms * 5 < SLOW) pace = Math.max(0, times - 1);
    return made;
  }

  /**
   * Works out ahead what a view of the edge is painted from under a hand:
   * the first move finds the picture read and all but its own change done.
   * Given up as soon as anything else of it is asked for.
   */
  readies(size: Size, job: EdgePaintJob) {
    this.goes();
    if (this.handOn) return;
    const ahead = new AbortController();
    this.ahead = ahead;
    const { signal } = ahead;
    const work = async () => {
      const photo = aimedAt(this.photoId);
      const { edge } = this;
      const now = photo && edge && liveEdge(photo, edge, null);
      if (!now) return;
      // Whichever value is dragged first, the picture is there for it.
      const { look: own } = now.shown;
      const look = { ...own, radius: own.radius || 1 };
      const { fringe } = job;
      // The largest pixels first: a hand begins with them, or soon needs them.
      for (let times = HALVINGS; times >= 0; times--) {
        const view = halved(job.view, times);
        if (!(await this.sees(size, view, look, times, !!fringe))) return;
        if (fringe) await this.shows(photo, size, view, times);
        if (signal.aborted || this.edge !== edge) return;
        const shown = { kind: 'look', look, times } as const;
        await renderEngine.selections.edgeReady(
          edge,
          { ...job, view, shown, under: null },
          signal,
        );
      }
    };
    // Given up, or its worker stopped: a hand has it worked out as it goes.
    work().catch(() => undefined);
  }

  /** Something of it is asked for now. */
  goes() {
    this.ahead?.abort();
    this.ahead = null;
  }

  /** Has the part of the photo that shows at hand there, for a view that changes its colors; false when it can't be. */
  async shows(
    photo: Photo,
    size: Size,
    view: EdgeView,
    times: number,
  ): Promise<boolean> {
    const { edge } = this;
    if (!edge) return false;
    const need = clothAt(size, view);
    const of = `${edge.id} ${shownName(photo)}`;
    const have = this.cloth[times];
    if (have?.of === of && pictureWillDo(have.at, need)) return true;
    try {
      const { results } = usePhotoStore.getState();
      const { key } = shownFrameOf(photo, results[photo.id]);
      const bitmap = await partShown(photo.id, key, need);
      if (this.edge?.id !== edge.id) {
        bitmap.close();
        return false;
      }
      renderEngine.selections.edgeShows(edge, need, bitmap, times);
      this.cloth[times] = { at: need, of };
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    }
  }

  /** Has the picture a look at the edge needs at hand where it is worked out; false when it can't be. `colors`: the view changes them (`shows`). */
  async sees(
    size: Size,
    view: EdgeView,
    look: EdgeLook,
    times: number,
    colors = false,
  ): Promise<boolean> {
    for (;;) {
      if (this.reading) await this.reading;
      const photo = aimedAt(this.photoId);
      const { edge } = this;
      if (this.closed || !edge || !photo) return false;
      const seen = seenAt(size, view, look.feather);
      const at = colors ? seenOver(seen, clothAt(size, view)) : seen;
      const need = pictureFor(size, at, look);
      if (!need) return true;
      const other = edgePicture(photo);
      const { results } = usePhotoStore.getState();
      const { key } = shownFrameOf(photo, results[this.photoId]);
      const of = other ? stableStringify(other) : shownName(photo);
      const have = this.seen[times];
      if (have?.of === of) {
        // All of another picture is there; of the one that shows, a part.
        if (!have.at || pictureWillDo(have.at, need)) return true;
      }
      const read = async () => {
        const { selections } = renderEngine;
        if (other) {
          const said = await areaAnswer(this.photoId, other);
          if (said.kind !== 'pixels' || this.edge?.id !== edge.id) return;
          selections.edgeSeesAll(edge, said);
          this.seen = Array.from({ length: HALVINGS + 1 }, () => ({
            at: null,
            of,
          }));
          return;
        }
        const bitmap = await partShown(this.photoId, key, need);
        if (this.edge?.id !== edge.id) return bitmap.close();
        selections.edgeSees(edge, need, bitmap, times);
        this.seen[times] = { at: need, of };
      };
      let failed = false;
      this.reading = read().catch((error: unknown) => {
        // The photo isn't drawn yet, or changed meanwhile.
        console.warn(error);
        failed = true;
      });
      await this.reading;
      this.reading = null;
      if (failed) return false;
    }
  }
}

/** The part of a photo's picture that shows, as large as asked for, or smaller while it is a preview: the worker makes it that large. */
function partShown(
  photoId: string,
  key: string,
  { of, box }: SeenAt,
): Promise<ImageBitmap> {
  const { width, height } = box;
  return renderEngine.frame(photoId, key, {
    preview: true,
    maxSide: Math.max(width, height),
    part: {
      x: box.x / of.width,
      y: box.y / of.height,
      width: width / of.width,
      height: height / of.height,
    },
  });
}

/** The picture of a photo that shows now, by name. */
function shownName(photo: Photo): string {
  const { results } = usePhotoStore.getState();
  const { key, version } = shownFrameOf(photo, results[photo.id]);
  return `${key} ${version}`;
}

const holds = new Map<string, EdgeHold>();

/** Keeps the edge of what a photo has selected where a hand can refine it, until let go; `views`: its whole mask too. */
export function keepEdge(photoId: string, views = false): () => void {
  let hold = holds.get(photoId);
  if (!hold) {
    hold = new EdgeHold(photoId);
    holds.set(photoId, hold);
  }
  const own = hold;
  own.users += 1;
  if (views) own.viewers += 1;
  void own.look();
  return () => {
    own.users -= 1;
    if (views) own.viewers -= 1;
    // Nothing shows it: nothing of it is to be ready.
    if (!own.viewers) own.goes();
    // One panel's in place of another's: it is the same edge.
    setTimeout(() => {
      if (own.users || holds.get(photoId) !== own) return;
      own.close();
      holds.delete(photoId);
    });
  };
}

/** `keepEdge` for as long as something is on the screen. */
export const useKeepEdge = (photoId: string, views = false) =>
  useEffect(() => keepEdge(photoId, views), [photoId, views]);

/** The edge a photo's whole mask is to be left with too, once it is there; null when no view shows it, so there is nothing to wait for. */
export function edgeForWhole(photoId: string): Promise<KeptEdge | null> | null {
  const hold = holds.get(photoId);
  if (!hold?.viewers) return null;
  return hold.look().then(() => (hold.viewers ? hold.edge : null));
}

/** The whole mask of a selection is there: so are its strokes. */
export const wholeDrawn = (photoId: string, area: Area) =>
  void holds.get(photoId)?.refresh(area);

/** The edge of a photo's selection as a hand has it now, shown before the whole is there. */
export type LiveEdge = {
  name: string;
  photoId: string;
  area: Area;
  size: Size;
  shown: Extract<EdgeShown, { kind: 'look' }>;
};

const NOTHING = {
  specks: 0,
  even: 0,
  radius: 0,
  contrast: 0,
  move: 0,
} as const;

/**
 * The edge of a photo's selection as it is now, for the stage alone; null
 * when nothing keeps it, or not yet. `kept` and `stroke` are `useEdgeHand`'s
 * of that photo (each is another as it changes: what renders goes by them).
 * `before`: as it was before any of it was refined.
 */
export function liveEdge(
  photo: Photo,
  kept: KeptEdge | undefined,
  stroke: EdgeStroke | null,
  before = false,
): LiveEdge | null {
  const hold = holds.get(photo.id);
  const { area } = photo;
  if (!hold || !kept || hold.edge !== kept || !area) return null;
  const size = layerFrame(photo);
  if (!hold.fits(photo, area, size)) return null;
  const own = before ? NOTHING : (edgeKept(area) ?? NOTHING);
  const values = edgeInPixels(own, size);
  const painted = !before && stroke ? [stroke] : [];
  const look: EdgeLook = {
    ...values,
    strokes: before ? [] : [...since(values.strokes, hold.laid), ...painted],
    feather: before ? 0 : featherInPixels(area.feather, size),
    invert: area.invert,
  };
  return {
    name: `${kept.id} ${kept.noise} ${hold.laid.length} ${stableStringify(look)}`,
    photoId: photo.id,
    area,
    size,
    shown: {
      kind: 'look',
      look,
      ...(before && hairNow(area) ? { bare: true as const } : {}),
    },
  };
}

/** Whether a photo's edge as it is now shows before its whole mask is there. */
export const isEdgeLive = (photo: Photo): boolean =>
  !!liveEdge(photo, useEdgeHand.getState().kept[photo.id], null);

/**
 * The line round a live edge as a view shows it, a mask of the screen's own
 * pixels; null when it can't be. `rough`: of larger ones, the hand being
 * ahead; asked for again once it rests, `rested` until it goes on.
 */
export async function lineOfEdge(
  { photoId, size, shown }: LiveEdge,
  own: EdgeView,
  rested: AbortSignal | null,
): Promise<{ mask: SelectionMask; rough: boolean } | null> {
  const hold = holds.get(photoId);
  hold?.goes();
  const times = hold?.times(!!rested) ?? 0;
  const view = halved(own, times);
  if (!(await hold?.sees(size, view, shown.look, times))) return null;
  const edge = hold?.edge;
  if (!edge || rested?.aborted) return null;
  try {
    const mask = await hold.paced(times, !!rested, () =>
      renderEngine.selections.edgeLine(edge, { ...shown, times }, view, rested),
    );
    return { mask, rough: times > 0 };
  } catch (error) {
    if (!rested?.aborted) console.warn(error);
    return null;
  }
}

/** The picture of a photo that shows, by name, while rendering: views that change its colors are painted anew with it. */
export const useShownName = (photo: Photo) =>
  usePhotoStore((s) => {
    const { key, version } = shownFrameOf(photo, s.results[photo.id]);
    return `${key} ${version}`;
  });

/**
 * Paints a view of a photo's edge, live or its whole mask, on a canvas of a
 * surface; false when it can't be, 'rough' when it is only roughly as it
 * will show, the hand being ahead: asked for again once it rests, `rested`
 * until it goes on.
 */
export async function paintEdgeView(
  surface: PaintSurface,
  on: number,
  photoId: string,
  size: Size,
  job: EdgePaintJob,
  rested: AbortSignal | null,
): Promise<boolean | 'rough'> {
  const hold = holds.get(photoId);
  if (!hold) return false;
  hold.goes();
  const { shown, fringe } = job;
  const look = shown.kind === 'look' ? shown.look : null;
  const times = look ? hold.times(!!rested) : 0;
  const view = halved(job.view, times);
  if (look && !(await hold.sees(size, view, look, times, !!fringe))) {
    return false;
  }
  const photo = aimedAt(photoId);
  if (fringe && photo) await hold.shows(photo, size, view, times);
  const { edge } = hold;
  if (!edge || rested?.aborted) return false;
  if (shown.kind !== 'look') {
    const drawn = await surface.paintEdge(on, edge, job);
    if (drawn && shown.kind === 'whole') hold.readies(size, job);
    return drawn;
  }
  const drawn = await hold.paced(times, !!rested, () =>
    surface.paintEdge(
      on,
      edge,
      { ...job, view, shown: { ...shown, times } },
      rested,
    ),
  );
  if (drawn && !times) hold.readies(size, job);
  return drawn && times ? 'rough' : drawn;
}
