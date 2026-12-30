import {
  type ColorSettings,
  type ColorShow,
  renderEngine,
} from '@photo/engine';

import {
  colorView,
  forgetPart,
  usePhotoStore,
  useSeenThrough,
} from '../../../entities/photo';

/** The last asked of each photo: one asked before it comes too late. */
const asked = new Map<string, number>();

/**
 * Shows the photo on the stage as it prints with these settings, its
 * plates, what changes; null: as it is. The photo itself, and all that is
 * made or measured of it, stay as they are.
 */
export async function seeThrough(
  photoId: string,
  color: ColorSettings | undefined,
  show: ColorShow | null,
): Promise<void> {
  const own = (asked.get(photoId) ?? 0) + 1;
  asked.set(photoId, own);
  const view = show ? await colorView(color, show) : undefined;
  if (asked.get(photoId) !== own) return;
  if (useSeenThrough.getState()[photoId] === view) return;
  // The worker may not have one nothing was done to: the stage shows its file.
  const photo = usePhotoStore.getState().photos[photoId];
  if (photo) void renderEngine.open(photoId, photo.source.blob);
  // Drawn as it was seen before.
  forgetPart(photoId);
  useSeenThrough.setState({ [photoId]: view });
}
