import { addAssets, slicesOf } from '@photo/doc';
import { type Photo, takeTool, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

/** The tool slices are drawn and saved by. */
export const SLICE_TOOL = 'slice';

const NONE: readonly string[] = [];

/** The slices in hand, by their ids. */
const useSlices = create<{ photoId: string | null; picked: readonly string[] }>(
  () => ({ photoId: null, picked: NONE }),
);

export const pickSlices = (photoId: string, picked: readonly string[]) =>
  useSlices.setState({ photoId, picked });

/** Those in hand that are there still. */
export function usePickedSlices(photo: Photo): readonly string[] {
  const picked = useSlices((s) => (s.photoId === photo.id ? s.picked : NONE));
  if (!picked.length) return NONE;
  const there = new Set(slicesOf(photo).map(({ id }) => id));
  return picked.filter((id) => there.has(id));
}

/** Layers made files of their own, or those they are already, in hand with the tool that saves them. */
export function makeAssets(photoId: string, layers: readonly string[]) {
  const { photos, edit } = usePhotoStore.getState();
  let made: readonly string[] = slicesOf(photos[photoId])
    .filter(({ of, alone }) => alone && of && layers.includes(of))
    .map(({ id }) => id);
  edit(photoId, (now) => {
    const edit = addAssets(now, layers);
    if (edit) made = edit.result;
    return edit;
  });
  takeTool(photoId, SLICE_TOOL);
  pickSlices(photoId, made);
}
