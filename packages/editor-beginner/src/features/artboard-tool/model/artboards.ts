import {
  type ArtboardSide,
  addArtboard,
  addArtboardBeside,
  artboardsOf,
  copyArtboards,
  drawArtboard,
  type Edit,
  editArtboard,
  fitArtboard,
  heldArtboards,
  holdArtboards,
  layOutArtboards,
  moveArtboards,
  orderArtboard,
  type PhotoDocument,
  removeArtboards,
  sizeArtboards,
  withArtScaled,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  translate,
  usePhotoStore,
} from '@photo/editor';
import {
  type Artboard,
  MAX_ARTBOARDS,
  type Rect,
  type Size,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

const NONE: readonly number[] = [];

/** The pages in hand, by their place among them, whether what is on them goes with them, and whether it is as much larger as they are made. */
export const useArtboards = create<{
  photoId: string | null;
  picked: readonly number[];
  art: boolean;
  scales: boolean;
}>(() => ({ photoId: null, picked: NONE, art: true, scales: false }));

export const pickArtboards = (photoId: string, picked: readonly number[]) =>
  useArtboards.setState({ photoId, picked });

export const boardsOf = (photo: Photo): readonly Artboard[] =>
  artboardsOf(photo)?.boards ?? [];

/** Those in hand that are there still. */
export function usePickedArtboards(photo: Photo): readonly number[] {
  const picked = useArtboards((s) =>
    s.photoId === photo.id ? s.picked : NONE,
  );
  const { length } = boardsOf(photo);
  return picked.filter((i) => i < length);
}

type Made<R> = (photo: PhotoDocument, frame: Size) => Edit<R> | null;

/** One change of the pages. */
function change<R>(photoId: string, make: Made<R>): R | null {
  let result: R | null = null;
  usePhotoStore.getState().edit(photoId, (now) => {
    const frame = layerFrame(now);
    const edit = heldArtboards(now, frame, (doc) => make(doc, frame));
    if (edit) result = edit.result;
    return edit;
  });
  return result;
}

/** A change of a page's size, with what is on it when that was asked for. */
export const sized =
  <R>(frame: Size, make: (photo: PhotoDocument) => Edit<R> | null) =>
  (now: PhotoDocument) =>
    useArtboards.getState().scales
      ? withArtScaled(now, frame, make)
      : make(now);

/** What a drag did, over: the canvas holds every page. */
export const holdAll = (photoId: string) =>
  usePhotoStore.getState().edit(photoId, (now) => {
    const grown = holdArtboards(now, layerFrame(now));
    return grown && { ...grown, label: 'Move artboard' };
  });

/** Too many already: said where one more was asked for. */
const full = () =>
  toast.add({
    type: 'info',
    title: translate('A canvas has up to {count} artboards', {
      count: MAX_ARTBOARDS,
    }),
  });

function added(photoId: string, make: Made<number>) {
  const at = change(photoId, make);
  if (at === null) full();
  else pickArtboards(photoId, [at]);
}

export const putBeside = (photoId: string, which: number, side: ArtboardSide) =>
  added(photoId, (now, frame) => addArtboardBeside(now, frame, which, side));

/** One more, after the others. */
export const putArtboard = (photoId: string) =>
  added(photoId, (now, frame) => {
    const edit = addArtboard(now, frame);
    return edit && { ...edit, result: artboardsOf(now)?.boards.length ?? 1 };
  });

export const putDrawn = (photoId: string, box: Rect) =>
  added(photoId, (now) => drawArtboard(now, box));

/** Copies beside: past the right of all that is there. */
export function duplicateArtboards(photoId: string, which: readonly number[]) {
  const { art } = useArtboards.getState();
  const made = change(photoId, (now, frame) => {
    const boards = artboardsOf(now)?.boards ?? [];
    const picked = which.map((i) => boards[i]);
    if (!picked.length) return null;
    const left = Math.min(...picked.map(({ x }) => x));
    const right = Math.max(...boards.map(({ x, width }) => x + width));
    const by = { x: right + GAP - left, y: 0 };
    return copyArtboards(now, frame, which, by, { art });
  });
  if (made) pickArtboards(photoId, made.boards);
  else full();
}
const GAP = 100;

export function dropArtboards(photoId: string, which: readonly number[]) {
  if (!which.length) return;
  change(photoId, (now) => removeArtboards(now, which));
  pickArtboards(photoId, NONE);
}

export const nudgeArtboards = (
  photoId: string,
  which: readonly number[],
  by: XY,
) =>
  change(photoId, (now, frame) =>
    moveArtboards(now, frame, which, by, {
      art: useArtboards.getState().art,
    }),
  );

export const resizeArtboards = (
  photoId: string,
  which: readonly number[],
  size: { width?: number; height?: number },
) =>
  change(photoId, (now, frame) =>
    sized(frame, (photo) =>
      eachSized(photo, which, (board) =>
        size.width && size.height ? size : alike(board, size),
      ),
    )(now),
  );

/** One side typed: the other goes with it while what is on it is scaled, or it would grow no larger. */
function alike(
  { width, height }: Size,
  size: { width?: number; height?: number },
): { width?: number; height?: number } {
  if (!useArtboards.getState().scales) return size;
  const by = size.width ? size.width / width : (size.height ?? height) / height;
  return { width: Math.round(width * by), height: Math.round(height * by) };
}

/** Pages `which` each of the size `of` says. */
function eachSized(
  photo: PhotoDocument,
  which: readonly number[],
  of: (board: Artboard) => { width?: number; height?: number },
): Edit | null {
  let next = photo;
  let last: Edit | null = null;
  for (const i of which) {
    const board = artboardsOf(next)?.boards[i];
    const edit = board && sizeArtboards(next, [i], of(board));
    if (!edit) continue;
    last = edit;
    next = { ...next, steps: edit.steps };
  }
  return last;
}

/** Upright ones on their side, and back. */
export const turnArtboards = (photoId: string, which: readonly number[]) =>
  change(photoId, (now) =>
    eachSized(now, which, ({ width, height }) => ({
      width: height,
      height: width,
    })),
  );

export const nameArtboard = (photoId: string, which: number, name: string) =>
  change(photoId, (now) => editArtboard(now, which, { name }));

/** As large as what is on it. */
export const fitToArt = (photoId: string, which: number) =>
  change(photoId, (now, frame) => fitArtboard(now, frame, which));

/** Moves one among the others; those in hand stay in hand. */
export function reorderArtboard(photoId: string, from: number, to: number) {
  const { picked } = useArtboards.getState();
  change(photoId, (now) => orderArtboard(now, from, to));
  const placeOf = (i: number) => {
    if (i === from) return to;
    if (from < i && i <= to) return i - 1;
    return to <= i && i < from ? i + 1 : i;
  };
  pickArtboards(photoId, picked.map(placeOf));
}

/** All in rows from the canvas's top left, which grows to hold them. */
export const laidOut =
  (photo: Photo, columns: number, gap: number) => (start: PhotoDocument) => {
    const { art } = useArtboards.getState();
    const frame = layerFrame({ ...photo, ...start });
    return heldArtboards(start, frame, (now) =>
      layOutArtboards(now, frame, { columns, gap, art }),
    );
  };
