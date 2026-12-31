import {
  addSlice,
  changeSlice,
  copySlices,
  divideSlices,
  type Edit,
  moveSlices,
  type PhotoDocument,
  removeSlices,
  type SliceInput,
  type SliceScale,
  setSliceScales,
  slicesFromGuides,
  slicesOf,
} from '@photo/doc';
import {
  layerFrame,
  liveForm,
  type Photo,
  translate,
  usePhotoStore,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { pickSlices } from '../../../shared/model/tools/slice-picks';

/** One change of the slices, what it made in hand. */
function change<R>(
  photoId: string,
  make: (photo: PhotoDocument) => Edit<R> | null,
): R | null {
  let result: R | null = null;
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = make(now);
    if (edit) result = edit.result;
    return edit;
  });
  return result;
}

export function drawSlice(photoId: string, box: Rect) {
  const id = change(photoId, (now) => addSlice(now, { box }));
  if (id) pickSlices(photoId, [id]);
}

export const setSlice = (photoId: string, id: string, input: SliceInput) =>
  change(photoId, (now) => changeSlice(now, id, input));

export const nudgeSlices = (photoId: string, ids: readonly string[], by: XY) =>
  change(photoId, (now) => moveSlices(now, ids, by));

export function dropSlices(photoId: string, ids: readonly string[] | null) {
  if (ids && !ids.length) return;
  change(photoId, (now) => removeSlices(now, ids ?? undefined));
  pickSlices(photoId, []);
}

/** Copies beside: as far as they are wide, or down where they would leave the canvas. */
export function duplicateSlices(photo: Photo, ids: readonly string[]) {
  const { width } = layerFrame(photo);
  const made = change(photo.id, (now) => {
    const copied = copySlices(now, ids);
    if (!copied?.layout) return null;
    const boxes = slicesOf(now).flatMap(({ id, box }) =>
      box && ids.includes(id) ? [box] : [],
    );
    const left = Math.min(...boxes.map((box) => box.x));
    const right = Math.max(...boxes.map((box) => box.x + box.width));
    const top = Math.min(...boxes.map((box) => box.y));
    const bottom = Math.max(...boxes.map((box) => box.y + box.height));
    const by =
      right + (right - left) <= width
        ? { x: right - left, y: 0 }
        : { x: 0, y: bottom - top };
    const at = { ...now, layout: copied.layout };
    const moved = moveSlices(at, copied.result, by);
    return { ...copied, layout: moved?.layout ?? copied.layout };
  });
  if (made) pickSlices(photo.id, made);
}

/** A drag of slices, copies of them with ⌥: one undo, all of it. */
export function movingSlices(photoId: string, which: readonly string[]) {
  const lay = liveForm(photoId, 'slices');
  let copied: Edit<string[]> | null = null;
  return {
    copy: () => {
      const now = usePhotoStore.getState().photos[photoId];
      copied = now ? copySlices(now, which) : null;
      const made = copied;
      if (!made) return null;
      // There before they are in hand.
      lay(() => made);
      return made.result;
    },
    to: (by: XY) =>
      lay((start) => {
        if (!copied) return moveSlices(start, which, by);
        const at = { ...start, layout: copied.layout };
        return moveSlices(at, copied.result, by) ?? copied;
      }),
  };
}

export function cutByGuides(photo: Photo) {
  const { edit } = usePhotoStore.getState();
  edit(photo.id, (now) => slicesFromGuides(now, layerFrame(now)));
  pickSlices(photo.id, []);
  if (!photo.layout?.guides?.length) {
    toast.add({
      type: 'info',
      title: translate('There are no guides on this photo'),
    });
  }
}

export const divided =
  (photo: Photo, within: string | null, columns: number, rows: number) =>
  (start: PhotoDocument) =>
    divideSlices(start, layerFrame({ ...photo, ...start }), {
      columns,
      rows,
      within,
    });

/** The sizes of all, or of these alone; null as those of all. */
export const setScales = (
  photoId: string,
  scales: readonly SliceScale[] | null,
  ids: readonly string[] | null = null,
) =>
  change(photoId, (now) => {
    if (!ids) return setSliceScales(now, scales);
    let at = now;
    let last: Edit<true> | null = null;
    for (const id of ids) {
      last = changeSlice(at, id, { scales }) ?? last;
      at = { ...at, layout: last?.layout };
    }
    return last && { ...last, label: 'Slice sizes' };
  });
