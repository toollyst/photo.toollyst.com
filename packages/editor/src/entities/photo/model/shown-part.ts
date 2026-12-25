import type { PartReport } from '@photo/engine';
import { create } from 'zustand';

/**
 * What is on the stage at 100 % and over, in the photo's own pixels, while
 * its full-size picture is still being made (the engine's `PartReport`),
 * by photo. The stage lets go of it once it has drawn that picture.
 */
export const useShownPart = create<Record<string, PartReport>>(() => ({}));

export function showPart(photoId: string, part: PartReport) {
  useShownPart.setState({ [photoId]: part });
}

/** The picture after the step `key` is here, made from `chain`: a part of another one goes. */
export function pictureHere(photoId: string, key: string, chain: string) {
  const part = useShownPart.getState()[photoId];
  if (part?.key === key && part.chain !== chain) forgetPart(photoId);
}

/** The photo closed, or the stage has the whole picture. */
export function forgetPart(photoId: string) {
  if (!useShownPart.getState()[photoId]) return;
  const { [photoId]: _gone, ...rest } = useShownPart.getState();
  useShownPart.setState(rest, true);
}
