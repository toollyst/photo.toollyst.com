import { DENOISE_TOOL, heldOwn, ownStep, switchOwn } from '@photo/doc';
import { getModels, stopModels, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

import { triedHeld } from './tools/held';

/** What the model needs on this device. */
export const NOISE_MODELS: readonly string[] = ['denoise'];

/** How much of the noise goes when it is first turned on: a little is left, so skin and cloth keep their grain. */
export const AI_NOISE_STRENGTH = 70;

/**
 * The photo it was turned on for while its model isn't here: on once that
 * is. `unseen`: just asked, where to get it not brought into view yet.
 */
const useWaiting = create<{ photoId: string | null; unseen: boolean }>(() => ({
  photoId: null,
  unseen: false,
}));

export const useAiNoiseWaits = (photoId: string) =>
  useWaiting((s) => s.photoId === photoId);

/** Whether where to get its model is still to be brought into view. */
export const useAiNoiseUnseen = (photoId: string) =>
  useWaiting((s) => s.unseen && s.photoId === photoId);

export const aiNoiseSeen = () => useWaiting.setState({ unseen: false });

const isOn = (photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return !!photo && !!ownStep(photo, DENOISE_TOOL)?.enabled;
};

function turn(photoId: string) {
  useWaiting.setState({ photoId: null });
  usePhotoStore.getState().edit(photoId, (photo, others) => {
    if (heldOwn(photo, [DENOISE_TOOL]).length) {
      triedHeld();
      return null;
    }
    return switchOwn(photo, DENOISE_TOOL, {
      others,
      values: { strength: AI_NOISE_STRENGTH },
    });
  });
}

/**
 * The switch pressed: AI noise reduction on or off, one undo, what it is set
 * to kept. Without its model (`here`) nothing happens to the photo until
 * that is got; pressed again, it isn't wanted any more.
 */
export function pressAiNoise(photoId: string, here: boolean) {
  if (isOn(photoId) || here) return turn(photoId);
  const { photoId: waiting } = useWaiting.getState();
  if (waiting === photoId) return leaveAiNoise();
  askAiNoise(photoId);
}

/** Wanted for the photo, its model not here: on once that is got, where it is said shown. */
export const askAiNoise = (photoId: string) =>
  useWaiting.setState({ photoId, unseen: true });

/** The model is not to be got after all: as if the switch had not been pressed. */
export function leaveAiNoise() {
  stopModels(NOISE_MODELS);
  useWaiting.setState({ photoId: null });
}

/** Gets the model, then turns it on for the photo that waits, wherever the person is by then. */
export async function getAiNoise() {
  if ((await getModels(NOISE_MODELS)) !== 'here') return;
  const { photoId } = useWaiting.getState();
  if (photoId && !isOn(photoId)) turn(photoId);
}
