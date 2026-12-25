import { pictureSnapshot, snapshotLayers } from '@photo/doc';

import {
  pictureWithSoon,
  setPhotoSnapshots,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * The small picture a snapshot has of itself, kept with it: made as it is
 * taken, while the photo is what it shows; for one without (taken before
 * these were, or while the photo was still being drawn) when a list of them
 * opens. No model is asked for one: a snapshot only a model could draw goes
 * without.
 */

/** Its side, in px: 36 px on a phone's screen. */
const SIDE = 108;

/** How long one is waited for while the photo is calculated: the next list that opens asks again. */
const WAIT_MS = 60_000;

/** Those on their way, by snapshot. */
const drawing = new Map<string, Promise<void>>();

const snapshotsOf = (photoId: string) =>
  usePhotoStore.getState().photos[photoId]?.snapshots ?? [];

/** The middle of a picture, square and small, as a data URL. */
async function smallOf(picture: ImageBitmap): Promise<string> {
  const side = Math.min(picture.width, picture.height);
  const canvas = new OffscreenCanvas(SIDE, SIDE);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    picture,
    (picture.width - side) / 2,
    (picture.height - side) / 2,
    side,
    side,
    0,
    0,
    SIDE,
    SIDE,
  );
  const file = await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function draw(photoId: string, id: string) {
  const until = performance.now() + WAIT_MS;
  const missing = () =>
    performance.now() < until &&
    snapshotsOf(photoId).some((each) => each.id === id && !each.picture);
  const layers = snapshotLayers(snapshotsOf(photoId), id);
  if (!layers || !missing()) return;
  const picture = await pictureWithSoon(photoId, () => layers, missing, {
    keptOnly: true,
  });
  if (!picture) return;
  try {
    const small = await smallOf(picture);
    if (!missing()) return;
    setPhotoSnapshots(
      photoId,
      pictureSnapshot(snapshotsOf(photoId), id, small),
    );
  } finally {
    picture.close();
  }
}

/** Gives a snapshot its small picture, if it has none and it can be drawn. */
export function drawSnapshotPicture(
  photoId: string,
  id: string,
): Promise<void> {
  let drawn = drawing.get(id);
  if (!drawn) {
    drawn = draw(photoId, id)
      // It goes without: a model's answer isn't kept, or the photo closed.
      .catch(() => {})
      .finally(() => drawing.delete(id));
    drawing.set(id, drawn);
  }
  return drawn;
}
