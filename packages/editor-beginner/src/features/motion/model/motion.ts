import {
  animationOf,
  clipSpan,
  type Edit,
  groupChain,
  type KeyRef,
  layerName,
  type PhotoDocument,
  setTimeline,
  stepRows,
  timelineOf,
  zoneSpans,
} from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import { type TimelineTrack, VIEW_TRACK } from '@photo/engine';
import { create } from 'zustand';

/*
 * The timeline as it is worked on: open or not, the keys picked, and how
 * near it is looked at. What it does to the photo are doc's own edits.
 */

type Motion = {
  on: boolean;
  /** Keys picked, to be moved, eased and taken away together. */
  keys: readonly KeyRef[];
  /** Pixels a second; null: all of it fits. */
  scale: number | null;
  /** The moments before and after are seen through the one shown. */
  onion: boolean;
  /** What a photo with neither is given: a timeline, or frames. */
  mode: MotionMode;
  /** The whole picture is what is moved, no layer. */
  view: boolean;
  /** Frames picked, to be timed and taken away together. */
  frames: readonly number[];
  /** What was asked for by its name, and is to open. */
  asked: MotionPart | null;
};

export type MotionPart = 'moves' | 'transition' | 'values';

/** By clips and keys over time, or picture by picture; a photo has one of them. */
export type MotionMode = 'timeline' | 'frames';

export const useMotion = create<Motion>(() => ({
  on: false,
  keys: [],
  scale: null,
  onion: false,
  mode: 'timeline',
  view: false,
  frames: [0],
  asked: null,
}));

/** Opens a part of the timeline, for the whole picture or what is selected. */
export const askMotion = (asked: MotionPart, view = false) =>
  useMotion.setState({ on: true, asked, view });

export const toggleMotion = () =>
  useMotion.setState(({ on }) => ({ on: !on, keys: [] }));

/** What the photo has, or would be given. */
export const modeOf = (photo: PhotoDocument, chosen: MotionMode): MotionMode =>
  timelineOf(photo) ? 'timeline' : animationOf(photo) ? 'frames' : chosen;

/** The rows' own ids of what is selected: the layer on top a part is on. */
export const topIds = (photo: PhotoDocument, ids: readonly string[]) => [
  ...new Set(
    ids.map((id) => {
      const within = photo.groups[id]
        ? id
        : photo.steps.find((step) => step.id === id)?.groupId;
      return groupChain(photo.groups, within).at(-1) ?? id;
    }),
  ),
];

/** How long a timeline not made yet will be. */
const LENGTH = 5;
const FPS = 30;

/** What the timeline is, or would be once something is put on it. */
export function lengthOf(photo: PhotoDocument) {
  const timeline = timelineOf(photo)?.timeline;
  return {
    duration: timeline?.duration ?? LENGTH,
    fps: timeline?.fps ?? FPS,
  };
}

export type MotionRow = {
  id: string;
  name: string;
  track: TimelineTrack | undefined;
  start: number;
  end: number;
};

/** The rows of the timeline: the whole picture, then the layers, the top one first. */
export function motionRows(photo: Photo): MotionRow[] {
  const tracks = timelineOf(photo)?.timeline.tracks ?? [];
  const rowOf = (id: string, name: string): MotionRow => ({
    id,
    name,
    track: tracks.find((track) => track.id === id),
    ...clipSpan(photo, id),
  });
  const [start, end] = zoneSpans(photo).layer;
  const layers = stepRows(photo, start, end).map((row) =>
    row.kind === 'group'
      ? rowOf(row.group.id, row.group.name)
      : rowOf(row.step.id, layerName(photo, row.step)),
  );
  return [rowOf(VIEW_TRACK, ''), ...layers.reverse()];
}

/** Makes an edit of the timeline; `key`: as long as it is the same, one undo. */
export const editMotion = (
  photoId: string,
  make: (photo: PhotoDocument) => Edit | null,
  key?: string,
) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = make(photo);
    return edit && (key ? { ...edit, key } : edit);
  });

/** The timeline taken away, with all its keys. */
export const removeTimeline = (photoId: string) =>
  editMotion(photoId, (photo) => setTimeline(photo, null));

/** The keys a mark is of are picked, all of them. */
export const isPicked = (
  keys: readonly KeyRef[],
  refs: readonly KeyRef[],
): boolean =>
  refs.every((ref) =>
    keys.some(
      (key) =>
        key.id === ref.id &&
        key.channel === ref.channel &&
        Math.abs(key.t - ref.t) < 1e-3,
    ),
  );
