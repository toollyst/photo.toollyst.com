import { canvasChange, pixelMap } from '@photo/doc';
import { heldTool, layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import {
  applyAffine,
  type CloneTransform,
  copiesFrom,
  type PlaneEdges,
  renderEngine,
  type Size,
} from '@photo/engine';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { finishedStep } from '../../../shared/lib/stage/small-picture';
import { pxBrush } from '../../../shared/model/tools/px-brush';
import { isStraight, STRAIGHT } from '../lib/turned';
import { CLONE, type PaintTool } from './settings';

/*
 * Where a tool copies from, put there by hand (⌥-click, or a finger after
 * its button): each stays, with how large, how turned and which way round
 * what is there lands, and is gone back to. One put on another open photo
 * is there for this one too. For this visit.
 */

export type Source = {
  id: number;
  /** The photo it is a place of, 0–1. */
  photoId: string;
  at: XY;
  /** How it lands. */
  turn: CloneTransform;
  /** Where the last stroke that copied from it began, and from where, by the photo it was painted on: in pixels of either. */
  begun: Readonly<Record<string, { start: XY; from: XY } | undefined>>;
  /** What is there; null until it is read. */
  picture: OffscreenCanvas | null;
};

type Sources = {
  /** Those of each tool, the newest first. */
  put: Readonly<Partial<Record<PaintTool, readonly Source[]>>>;
  /** The one a tool copies from on each photo; null: none of them. */
  now: Readonly<Record<string, number | null | undefined>>;
  /** The next press puts one, on this photo with this tool. */
  asks: string | null;
};

const useSources = create<Sources>(() => ({ put: {}, now: {}, asks: null }));

const NONE: readonly Source[] = [];
const keyOf = (photoId: string, tool: PaintTool) => `${photoId} ${tool}`;

/** The one picked on a photo; the clone stamp, which finds none by itself, goes on with the last put there. */
function nowOf(
  { put, now }: Sources,
  photoId: string,
  tool: PaintTool,
): Source | null {
  const all = put[tool] ?? NONE;
  const picked = now[keyOf(photoId, tool)];
  if (picked === null) return null;
  return (
    all.find(({ id }) => id === picked) ??
    (tool === CLONE ? all.find((each) => each.photoId === photoId) : null) ??
    null
  );
}

export const useSource = (photoId: string, tool: PaintTool): Source | null =>
  useSources((s) => nowOf(s, photoId, tool));

export const sourceNow = (photoId: string, tool: PaintTool): Source | null =>
  nowOf(useSources.getState(), photoId, tool);

/** All there are for a tool, on whichever open photo, the newest first. */
export const useSourcesPut = (tool: PaintTool): readonly Source[] =>
  useSources((s) => s.put[tool] ?? NONE);

export const useAsksSource = (photoId: string, tool: PaintTool): boolean =>
  useSources((s) => s.asks === keyOf(photoId, tool));

export const asksSource = (photoId: string, tool: PaintTool): boolean =>
  useSources.getState().asks === keyOf(photoId, tool);

export const askSource = (photoId: string, tool: PaintTool | null) =>
  useSources.setState({ asks: tool && keyOf(photoId, tool) });

const change = (id: number, how: (source: Source) => Partial<Source>) =>
  useSources.setState(({ put }) => ({
    put: Object.fromEntries(
      Object.entries(put).map(([tool, all]) => [
        tool,
        all.map((each) => (each.id === id ? { ...each, ...how(each) } : each)),
      ]),
    ),
  }));

let last = 0;

/** Puts one there and copies from it: here, and with the clone stamp on the photos that have it in hand. */
export function putSource(photoId: string, tool: PaintTool, at: XY) {
  const id = ++last;
  const one: Source = {
    id,
    photoId,
    at,
    turn: STRAIGHT,
    begun: {},
    picture: null,
  };
  const there =
    tool === CLONE
      ? Object.keys(usePhotoStore.getState().photos).filter(
          (each) => heldTool(each) === tool,
        )
      : [];
  useSources.setState(({ put, now }) => ({
    put: { ...put, [tool]: [one, ...(put[tool] ?? NONE)] },
    now: {
      ...now,
      ...Object.fromEntries(
        [photoId, ...there].map((each) => [keyOf(each, tool), id]),
      ),
    },
    asks: null,
  }));
  void lookAt(one, tool);
}

/** Copies from one that was put before; null: a place is found by itself. */
export const pickSource = (
  photoId: string,
  tool: PaintTool,
  id: number | null,
) =>
  useSources.setState(({ now }) => ({
    now: { ...now, [keyOf(photoId, tool)]: id },
    asks: null,
  }));

/** Takes one away; the one put before it is copied from instead. */
export const dropSource = (photoId: string, tool: PaintTool, id: number) =>
  useSources.setState(({ put, now }) => {
    const all = put[tool] ?? NONE;
    const at = all.findIndex((each) => each.id === id);
    const left = all.filter((each) => each.id !== id);
    return {
      put: { ...put, [tool]: left },
      now: {
        ...now,
        [keyOf(photoId, tool)]: (left[at] ?? left[at - 1])?.id ?? null,
      },
    };
  });

/** Has what is there land larger, turned or mirrored. */
export const turnSource = (id: number, turn: CloneTransform) =>
  change(id, () => ({ turn }));

/** How large what is read round a source is drawn, in pixels, and how much of the photo that is at least. */
const SEEN = { side: 88, least: 24 };

/** Reads what is round it, as wide as the brush, for its picture in the list. */
async function lookAt({ id, photoId, at }: Source, tool: PaintTool) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  try {
    void renderEngine.open(photoId, photo.source.blob);
    const picture = await renderEngine.frame(photoId, finishedStep(photo));
    const frame = layerFrame(photo);
    const wide = Math.max(
      SEEN.least,
      pxBrush(tool, Math.min(frame.width, frame.height)),
    );
    const side = (wide * picture.width) / frame.width;
    const canvas = new OffscreenCanvas(SEEN.side, SEEN.side);
    const context = canvas.getContext('2d');
    if (context) {
      context.imageSmoothingQuality = 'high';
      context.drawImage(
        picture,
        at.x * picture.width - side / 2,
        at.y * picture.height - side / 2,
        side,
        side,
        0,
        0,
        SEEN.side,
        SEEN.side,
      );
    }
    picture.close();
    change(id, () => ({ picture: canvas }));
  } catch (error) {
    // Its place is what counts: the list shows it without a picture.
    console.warn(error);
  }
}

/** What a stroke that begins somewhere copies: from where, 0–1 of the photo that is of, and how it lands. */
export type Copied = { from: XY; fromTransform?: CloneTransform };

/** Where a brush at `at` (pixels of the photo) copies from; `aligned`: on from where the last stroke did. */
export function copiedFrom(
  { at: put, turn, begun, photoId: of }: Source,
  photoId: string,
  at: XY,
  { aligned, plane }: { aligned: boolean; plane?: PlaneEdges },
): Copied {
  const lands = isStraight(turn) ? {} : { fromTransform: turn };
  const { photos } = usePhotoStore.getState();
  const [photo, other] = [photos[photoId], photos[of]];
  const before = aligned ? begun[photoId] : undefined;
  if (!before || !photo || !other) return { from: put, ...lands };
  const [frame, there] = [layerFrame(photo), layerFrame(other)];
  const share = ({ x, y }: XY, size: Size) => ({
    x: x / size.width,
    y: y / size.height,
  });
  const start = share(before.start, frame);
  const back = copiesFrom(
    {
      erase: false,
      size: 1,
      points: [start.x, start.y],
      from: share(before.from, there),
      ...lands,
    },
    frame,
    of === photoId ? { plane } : { of: { size: there, scale: 1 } },
  );
  const from = back?.([at.x, at.y]);
  return {
    from: from ? share({ x: from[0], y: from[1] }, there) : put,
    ...lands,
  };
}

/** A stroke began at `start` (pixels of the photo) and copied from there: the next goes on from that. */
export function beganAt(
  photoId: string,
  { id, photoId: of }: Source,
  start: XY,
  { from }: Copied,
) {
  const other = usePhotoStore.getState().photos[of];
  if (!other) return;
  const { width, height } = layerFrame(other);
  change(id, ({ begun }) => ({
    begun: {
      ...begun,
      [photoId]: { start, from: { x: from.x * width, y: from.y * height } },
    },
  }));
}

/** A photo cropped, turned or closed: its sources go with its pixels, or away. */
function follow(photo: Photo | undefined, before: Photo) {
  const { put } = useSources.getState();
  const all = Object.values(put).flat();
  const { id } = before;
  if (!all.some((each) => each.photoId === id || each.begun[id])) return;
  const gone = !photo;
  const how = photo && canvasChange(before, photo, photo.source);
  if (!gone && !how) return;
  const place = (each: Source): Source[] => {
    const { [id]: _, ...begun } = each.begun;
    if (each.photoId !== id) return [{ ...each, begun }];
    if (gone) return [];
    if (!how || how === 'lost') return [{ ...each, begun: {} }];
    const [x, y] = applyAffine(
      pixelMap(how),
      each.at.x * how.from.width,
      each.at.y * how.from.height,
    );
    return [
      {
        ...each,
        begun: {},
        at: { x: x / how.to.width, y: y / how.to.height },
      },
    ];
  };
  useSources.setState({
    put: Object.fromEntries(
      Object.entries(put).map(([tool, each]) => [tool, each.flatMap(place)]),
    ),
  });
}

usePhotoStore.subscribe(({ photos }, { photos: was }) => {
  if (photos === was) return;
  for (const [id, before] of Object.entries(was)) {
    const photo = photos[id];
    if (photo === before) continue;
    if (!photo || photo.steps !== before.steps) follow(photo, before);
  }
});
