import { create } from 'zustand';

import { documentDrawn } from '../../../entities/photo';
import { madeFrom } from '../lib/stage-of';

/** The pixels the stage shows of a photo: one of the worker's pictures, at the size it is shown at or a little more. */
export type ShownPixels = {
  /** Whose they are: the stage lets go of them as the next come. */
  bitmap: ImageBitmap;
  /** The step they are the picture after, and what that was made from. */
  key: string;
  version: string;
  /** Its long side in the photo's own pixels. */
  full: number;
};

/** By photo. */
export const useShownPixels = create<
  Readonly<Record<string, ShownPixels | undefined>>
>(() => ({}));

export const noteShownPixels = (photoId: string, pixels: ShownPixels) =>
  useShownPixels.setState({ [photoId]: pixels });

/** The element that drew them is gone, and nothing took its place. */
export function forgetShownPixels(photoId: string, key: string) {
  if (useShownPixels.getState()[photoId]?.key === key) {
    useShownPixels.setState({ [photoId]: undefined });
  }
}

/** The document the picture on the stage is of; null when none is known. */
export const useDocumentShown = (photoId: string) => {
  const version = useShownPixels((s) => s[photoId]?.version);
  return version ? documentDrawn(photoId, madeFrom(version)) : null;
};
