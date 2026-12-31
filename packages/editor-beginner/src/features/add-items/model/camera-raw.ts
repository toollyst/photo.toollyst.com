import { rawStep } from '@photo/doc';
import {
  type FlowOutcome,
  isRaw,
  type Photo,
  photoOrigin,
  runFeature,
  translate,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { useBeginner } from '../../../shared/model/stage/beginner';

/** The photos being developed now, for their tile's spinner. */
export const useDeveloping = create<{ ids: readonly string[] }>(() => ({
  ids: [],
}));

const setDeveloping = (photoId: string, on: boolean) =>
  useDeveloping.setState(({ ids }) => ({
    ids: on ? [...ids, photoId] : ids.filter((id) => id !== photoId),
  }));

/**
 * Whether Camera RAW has something to work on: a photo it already develops,
 * or one opened from a RAW file (what developing reads).
 */
export function canDevelop(photo: Photo): boolean {
  const origin = photoOrigin(photo.id);
  return !!rawStep(photo) || (origin?.kind === 'file' && isRaw(origin.file));
}

/** The Camera RAW step picked alone, its values in its bar. */
function pickRaw(photoId: string, stepId: string) {
  usePhotoStore.getState().select(photoId, { kind: 'step', stepId });
  usePicked.getState().clear();
  useBeginner.getState().setSettings(false);
}

/** What is selected and picked now, to tell whether the person moved on. */
const pickedNow = (photoId: string) =>
  JSON.stringify([
    usePhotoStore.getState().photos[photoId]?.selection,
    usePicked.getState().ids,
  ]);

const notDeveloped = (description: string) =>
  toast.add({
    type: 'error',
    title: translate('Couldn’t develop the RAW photo'),
    description,
  });

/**
 * The photo's Camera RAW: picked when it has one; else its RAW file is read
 * and developed, which takes a while and goes on with the sheet closed. It
 * is picked when done, unless something else was picked meanwhile. Whether
 * it is there now.
 */
export async function addCameraRaw(photoId: string): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo || useDeveloping.getState().ids.includes(photoId)) return false;
  const own = rawStep(photo);
  if (own) {
    pickRaw(photoId, own.id);
    return true;
  }
  const before = pickedNow(photoId);
  setDeveloping(photoId, true);
  try {
    const outcome = (await runFeature(
      photoId,
      'camera-raw',
      {},
    )) as FlowOutcome<string>;
    if (outcome.done) {
      if (pickedNow(photoId) === before) pickRaw(photoId, outcome.result);
      return true;
    }
    // A photo changed meanwhile has said so itself (`toldChanged`).
    if (outcome.problem.problem === 'not-raw') {
      notDeveloped(translate('Its RAW file can’t be read on this device.'));
    }
  } catch {
    notDeveloped(
      translate('Check your connection and that the file is still there.'),
    );
  } finally {
    setDeveloping(photoId, false);
  }
  return false;
}
