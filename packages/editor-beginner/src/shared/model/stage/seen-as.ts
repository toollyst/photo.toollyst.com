import { type PhotoDocument, stepOf } from '@photo/doc';
import {
  type Photo,
  selectedLayerIds,
  usePhotoStore,
  useStageView,
  viewOf,
  zoomStage,
} from '@photo/editor';
import { create } from 'zustand';

/*
 * Other ways the photo is seen while it is worked on: only some of its
 * layers, its layers as lines, as the pixels of a smaller file, without what
 * will be cut off, by eyes that see fewer colors, repeated, under another. Of the window alone: no edit, and gone with the editor.
 */

/** In place of the photo's own picture, one at a time. */
export type SeenWay =
  | { of: 'only'; photoId: string; ids: readonly string[]; on: boolean }
  | { of: 'lines' }
  | { of: 'pixels'; side: number };

/** Eyes without one of the three kinds of cones: no red, no green, no blue. */
export type Eyes = 'protan' | 'deutan' | 'tritan';

type SeenAs = {
  way: SeenWay | null;
  /** The longest side the pixels were last seen at. */
  side: number;
  /** What is outside the pages, or in the bleed, isn't there. */
  inside: boolean;
  eyes: Eyes | null;
  /** Itself on every side of it, and what is painted over an edge comes in from the other. */
  tiled: boolean;
  /** The middle of each page, and the parts a television may cut. */
  marks: boolean;
  /** Another open photo laid over it, so much of it seen (0–100). */
  over: { photoId: string; opacity: number } | null;
};

const START: SeenAs = {
  way: null,
  side: 1080,
  inside: false,
  eyes: null,
  tiled: false,
  marks: false,
  over: null,
};

export const useSeenAs = create<SeenAs>(() => START);

export const endSeenWay = () => useSeenAs.setState({ way: null });

/** As it is, all of it: the editor is left. */
export const endSeenAs = () => useSeenAs.setState({ ...START });

const isThere = (photo: PhotoDocument, id: string) =>
  !!photo.groups[id] || !!stepOf(photo, id);

/** The way a photo is seen now; only layers that are still there. */
export function wayOf(photo: Photo, way: SeenWay | null): SeenWay | null {
  if (way?.of !== 'only') return way;
  return way.photoId === photo.id && way.ids.some((id) => isThere(photo, id))
    ? way
    : null;
}

export const useSeenWay = (photo: Photo): SeenWay | null =>
  wayOf(
    photo,
    useSeenAs((s) => s.way),
  );

/** Only what is selected, or all of it again; whether there was anything to. */
export function toggleOnly(photoId: string): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return false;
  if (wayOf(photo, useSeenAs.getState().way)?.of === 'only') {
    endSeenWay();
    return true;
  }
  const ids = selectedLayerIds(photo);
  if (!ids.length) return false;
  useSeenAs.setState({ way: { of: 'only', photoId, ids, on: false } });
  return true;
}

export const toggleLines = () =>
  useSeenAs.setState(({ way }) => ({
    way: way?.of === 'lines' ? null : { of: 'lines' },
  }));

export const togglePixels = () =>
  useSeenAs.setState(({ way, side }) => ({
    way: way?.of === 'pixels' ? null : { of: 'pixels', side },
  }));

export const seePixelsAt = (side: number) =>
  useSeenAs.setState({ way: { of: 'pixels', side }, side });

export const toggleInside = () =>
  useSeenAs.setState(({ inside }) => ({ inside: !inside }));

export const toggleEyes = (eyes: Eyes) =>
  useSeenAs.setState((now) => ({ eyes: now.eyes === eyes ? null : eyes }));

/** Repeats it; seen whole, it is made small enough for what is round it. */
export function toggleTiled(photoId: string) {
  const { tiled } = useSeenAs.getState();
  useSeenAs.setState({ tiled: !tiled });
  const { zooms } = useStageView.getState();
  if (!tiled && viewOf(photoId).zoom === null) {
    zoomStage(photoId, (zooms[photoId] ?? 1) / 2);
  }
}

export const toggleMarks = () =>
  useSeenAs.setState(({ marks }) => ({ marks: !marks }));

/** The photo laid over this one; not itself, nor one that was closed. */
export const useOver = (photoId: string) => {
  const over = useSeenAs((s) => s.over);
  const there = usePhotoStore((s) => !!over && !!s.photos[over.photoId]);
  return there && over?.photoId !== photoId ? over : null;
};

/** The open photos that can be laid over one. */
export const overable = (photoId: string): string[] =>
  usePhotoStore.getState().tabs.filter((id) => id !== photoId);

/** Another open photo over this one, half seen through; whether there is one. */
export function toggleOver(photoId: string): boolean {
  const { over } = useSeenAs.getState();
  const [first] = overable(photoId);
  if (!over && !first) return false;
  useSeenAs.setState({ over: over ? null : { photoId: first, opacity: 50 } });
  return true;
}
