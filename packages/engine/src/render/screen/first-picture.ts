import type { PhotoState } from '../state';

/*
 * Worker only. A large photo is drawn small first, in a quarter of a
 * second or less. Said and left at once for the full size, that picture
 * would be asked for by the window only to wait there until all of it was
 * done: a second or more in which nothing seems to have happened. So the
 * worker stays for the window to come for it, and no longer.
 */

/** The longest it stays: a window with no such photo on it doesn't come. */
const STAYS_MS = 200;

/** The window took a picture of the photo for its screen: whoever stayed for that goes on. */
export function pictureTaken(photo: PhotoState) {
  photo.asked = true;
  photo.taken?.();
}

/**
 * Until the window takes the photo's picture, a newer run comes, or it takes
 * too long to; at once for a photo no screen came for last time. One just
 * opened shows its file, so the first edit of it is the first it may.
 */
export function untilTaken(photo: PhotoState): Promise<void> {
  if (photo.asked === false) return Promise.resolve();
  return new Promise((resolve) => {
    const go = () => {
      clearTimeout(timer);
      photo.taken = null;
      photo.replaced.delete(go);
      resolve();
    };
    const timer = setTimeout(() => {
      // It isn't on the screen any more: the next one doesn't stay.
      photo.asked = false;
      go();
    }, STAYS_MS);
    photo.taken = go;
    photo.replaced.add(go);
  });
}
