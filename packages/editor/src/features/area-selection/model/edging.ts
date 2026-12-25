import {
  beforeEdge,
  edgeKept,
  edgePicture,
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
  stableStringify,
} from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import {
  areaAnswer,
  areaEdge,
  layerFrame,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';
import { useModelsHere } from '../../../shared/models';
import { useTools } from '../../../shared/tools';
import { madeOf, modelsHere } from './made-of';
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
const firstOf = (area: Area): Area => ({ ...beforeEdge(area), invert: false });

/** What an edge is refined on, by name: another, and it is kept anew. */
function firstName(photo: Document, area: Area, frame: Size) {
  const { corner } = edgeKept(area) ?? {};
  return `${madeOf(photo, firstOf(area), frame)} ${stableStringify(corner ?? null)}`;
}

/** The part of a picture at hand where an edge is worked out, and which picture it is of. */
type AtHand = { at: SeenAt | null; of: string };
/** The same for views of the edge as it shows, and of larger pixels for while a hand moves. */
type BothAtHand = { fine: AtHand | null; rough: AtHand | null };
const sizeOf = (rough: boolean) => (rough ? 'rough' : 'fine');

/** While a hand moves, an edge worked out slower than this (ms) goes on in larger pixels, and one as fast as that in smaller ones again. */
const SLOW = 60;
/** Pixels are halved this often at most. */
const ROUGHEST = 2;
const halvedBy = (view: EdgeView, times: number) => {
  let made = view;
  for (let i = 0; i < times; i++) made = halved(made);
  return made;
};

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
  /** The part of its picture at hand there. */
  private seen: BothAtHand = { fine: null, rough: null };
  private reading: Promise<void> | null = null;
  /** The part of the photo that shows at hand there. */
  private cloth: BothAtHand = { fine: null, rough: null };
  /** How often the screen's pixels are halved while a hand moves: as many as keep up with it. */
  private pace = 1;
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
          void this.look();
        }
      }),
      useTools.subscribe((state, before) => {
        if (state.following !== before.following) void this.look();
      }),
      useModelsHere.subscribe(() => void this.look()),
      selections.whenPaintLost(() => {
        this.lose();
        void this.look();
      }),
    ];
    void this.look();
  }

  close() {
    this.closed = true;
    for (const stop of this.stops) stop();
    if (this.edge) renderEngine.selections.letEdgeGo(this.edge);
    this.lose();
  }

  private lose() {
    this.edge = null;
    this.first = null;
    this.laid = [];
    this.seen = { fine: null, rough: null };
    this.cloth = { fine: null, rough: null };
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

  /** Keeps what is refined now, unless it is kept, or its photo still changes; once it is there. */
  look(): Promise<void> {
    if (this.asking) return this.asking.then(() => this.look());
    const { photos, computing } = usePhotoStore.getState();
    const photo = photos[this.photoId];
    const area = photo?.area;
    if (this.closed || !photo || !area) return Promise.resolve();
    const frame = layerFrame(photo);
    const first = firstName(photo, area, frame);
    if (this.edge && first === this.first) return Promise.resolve();
    if (
      !isAreaAlone(area) &&
      (computing[this.photoId] || useTools.getState().following)
    ) {
      return Promise.resolve();
    }
    // Not downloaded only to refine it: its line isn't there either.
    if (!modelsHere(area)) return Promise.resolve();
    return this.ask(photo, area, frame, first);
  }

  /** What of it is new since: its strokes, once the whole has them. */
  async refresh(area: Area) {
    const strokes = edgeKept(area)?.strokes ?? [];
    if (!this.edge || (!strokes.length && !this.laid.length)) return;
    if (this.asking) await this.asking;
    const photo = usePhotoStore.getState().photos[this.photoId];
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
        if (this.first !== first) this.seen = { fine: null, rough: null };
        this.edge = edge;
        this.first = first;
        this.laid = strokes.slice(0, edge.laid);
        this.tell();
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

  /** How often the screen's pixels are halved for it now; `rested`: the hand stands still, so not at all. */
  halvings(rested: boolean): number {
    const { on, stroke } = useEdgeHand.getState();
    const { photoId } = this;
    const hand = on === photoId || stroke?.photoId === photoId;
    return hand && !rested ? this.pace : 0;
  }

  /** Works on it in pixels halved that often, and goes by how long that took from then on. */
  async paced<T>(halvings: number, work: () => Promise<T>): Promise<T> {
    const from = performance.now();
    const made = await work();
    const ms = performance.now() - from;
    if (halvings !== this.halvings(false)) return made;
    if (ms > SLOW) this.pace = Math.min(ROUGHEST, halvings + 1);
    // In pixels half as wide it takes up to four times as long.
    else if (ms * 4 < SLOW) this.pace = Math.max(0, halvings - 1);
    return made;
  }

  /** Has the part of the photo that shows at hand there, for a view that changes its colors; false when it can't be. */
  async shows(
    photo: Photo,
    size: Size,
    view: EdgeView,
    rough: boolean,
  ): Promise<boolean> {
    const { edge } = this;
    if (!edge) return false;
    const need = clothAt(size, view);
    const of = `${edge.id} ${shownName(photo)}`;
    const have = this.cloth[sizeOf(rough)];
    if (have?.of === of && pictureWillDo(have.at, need)) return true;
    try {
      const { results } = usePhotoStore.getState();
      const { key } = shownFrameOf(photo, results[photo.id]);
      const bitmap = await partShown(photo.id, key, need);
      if (this.edge?.id !== edge.id) {
        bitmap.close();
        return false;
      }
      renderEngine.selections.edgeShows(edge, need, bitmap, rough);
      this.cloth[sizeOf(rough)] = { at: need, of };
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    }
  }

  /** Has the picture a look at the edge needs at hand where it is worked out; false when it can't be. */
  async sees(
    size: Size,
    view: EdgeView,
    look: EdgeLook,
    rough: boolean,
  ): Promise<boolean> {
    for (;;) {
      if (this.reading) await this.reading;
      const photo = usePhotoStore.getState().photos[this.photoId];
      const { edge } = this;
      if (this.closed || !edge || !photo) return false;
      const need = pictureFor(size, seenAt(size, view, look.feather), look);
      if (!need) return true;
      const other = edgePicture(photo);
      const { results } = usePhotoStore.getState();
      const { key } = shownFrameOf(photo, results[this.photoId]);
      const of = other ? stableStringify(other) : shownName(photo);
      const have = this.seen[sizeOf(rough)];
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
          this.seen = { fine: { at: null, of }, rough: { at: null, of } };
          return;
        }
        const bitmap = await partShown(this.photoId, key, need);
        if (this.edge?.id !== edge.id) return bitmap.close();
        selections.edgeSees(edge, need, bitmap, rough);
        this.seen[sizeOf(rough)] = { at: need, of };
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

/** The part of a photo's picture that shows, as large as asked for. */
async function partShown(
  photoId: string,
  key: string,
  { of, box }: SeenAt,
): Promise<ImageBitmap> {
  const { width, height } = box;
  const bitmap = await renderEngine.frame(photoId, key, {
    preview: true,
    maxSide: Math.max(width, height),
    part: {
      x: box.x / of.width,
      y: box.y / of.height,
      width: width / of.width,
      height: height / of.height,
    },
  });
  // A preview of a large photo is smaller than asked for.
  if (bitmap.width === width && bitmap.height === height) return bitmap;
  const own = await createImageBitmap(bitmap, {
    resizeWidth: width,
    resizeHeight: height,
  });
  bitmap.close();
  return own;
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
  return () => {
    own.users -= 1;
    if (views) own.viewers -= 1;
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
 * when nothing keeps it, or not yet. `before`: as it was before any of it
 * was refined.
 */
export function liveEdge(photo: Photo, before = false): LiveEdge | null {
  const hold = holds.get(photo.id);
  const { area } = photo;
  if (!hold?.edge || !area) return null;
  const size = layerFrame(photo);
  if (!hold.fits(photo, area, size)) return null;
  const { stroke } = useEdgeHand.getState();
  const own = before ? NOTHING : (edgeKept(area) ?? NOTHING);
  const values = edgeInPixels(own, size);
  const painted =
    !before && stroke?.photoId === photo.id ? [stroke.stroke] : [];
  const look: EdgeLook = {
    ...values,
    strokes: before ? [] : [...since(values.strokes, hold.laid), ...painted],
    feather: before ? 0 : featherInPixels(area.feather, size),
    invert: area.invert,
  };
  return {
    name: `${hold.edge.id} ${hold.laid.length} ${stableStringify(look)}`,
    photoId: photo.id,
    area,
    size,
    shown: { kind: 'look', look },
  };
}

/**
 * The line round a live edge as a view shows it, a mask of the screen's own
 * pixels; null when it can't be. `rough`: of larger ones, the hand being
 * ahead; asked for again once it `rested`.
 */
export async function lineOfEdge(
  { photoId, size, shown }: LiveEdge,
  own: EdgeView,
  rested: boolean,
): Promise<{ mask: SelectionMask; rough: boolean } | null> {
  const hold = holds.get(photoId);
  const halvings = hold?.halvings(rested) ?? 0;
  const rough = halvings > 0;
  const view = halvedBy(own, halvings);
  if (!(await hold?.sees(size, view, shown.look, rough))) return null;
  const edge = hold?.edge;
  if (!edge) return null;
  try {
    const mask = await hold.paced(halvings, () =>
      renderEngine.selections.edgeLine(edge, { ...shown, rough }, view),
    );
    return { mask, rough };
  } catch (error) {
    console.warn(error);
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
 * will show, the hand being ahead: asked for again once it `rested`.
 */
export async function paintEdgeView(
  surface: PaintSurface,
  on: number,
  photoId: string,
  size: Size,
  job: EdgePaintJob,
  rested: boolean,
): Promise<boolean | 'rough'> {
  const hold = holds.get(photoId);
  if (!hold) return false;
  const { shown, fringe } = job;
  const look = shown.kind === 'look' ? shown.look : null;
  const halvings = look ? hold.halvings(rested) : 0;
  const rough = halvings > 0;
  const view = halvedBy(job.view, halvings);
  if (look && !(await hold.sees(size, view, look, rough))) return false;
  const photo = usePhotoStore.getState().photos[photoId];
  if (fringe && photo) await hold.shows(photo, size, view, rough);
  const { edge } = hold;
  if (!edge) return false;
  if (shown.kind !== 'look') return surface.paintEdge(on, edge, job);
  const drawn = await hold.paced(halvings, () =>
    surface.paintEdge(on, edge, { ...job, view, shown: { ...shown, rough } }),
  );
  return drawn && rough ? 'rough' : drawn;
}
