import { addAssets, isThingStep, slicesOf } from '@photo/doc';
import {
  layerTreeOf,
  msg,
  type Photo,
  takeTool,
  usePhotoStore,
} from '@photo/editor';
import { create } from 'zustand';

import { say } from '../../lib/say';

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
/** Every layer that shows a file of its own (Photoshop's Layers to Files), ready to be exported. */
export function everyLayerAlone(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const layers = photo
    ? layerTreeOf(photo).flatMap(({ id, step, group }) =>
        // What corrects the photo draws nothing of its own.
        (group ?? step)?.enabled &&
        (group ? group.board && !group.adjusts : step && isThingStep(step))
          ? [id]
          : [],
      )
    : [];
  if (!layers.length) {
    return say(msg('No layer that shows has anything of its own.'));
  }
  makeAssets(photoId, layers);
}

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
