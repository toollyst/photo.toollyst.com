import {
  drawnSoFar,
  forgetStrokeDrawings,
  keepDrawn,
} from '../../strokes/stroke-cache';
import { onDeviceLost } from '../device';
import {
  closePicture,
  copyOfPicture,
  type Picture,
  pictureBytes,
} from '../picture';

/*
 * Worker only. The GPU engine's strokes kept (`render/strokes/stroke-cache.ts`),
 * as `render/strokes/stroke-canvas.ts` keeps the 8-bit engine's: a copy of what
 * the longest run of a layer's strokes painted to go on painting over,
 * and a copy of what the picture holds once the rest are painted, kept
 * for the next stroke. Copies are exact: floats moved, not drawn. A lost
 * device takes them all: they are painted again from the strokes.
 */

onDeviceLost(() => forgetStrokeDrawings());

/** What the longest run of strokes (by their `strokeKeys`) painted, as a new picture, and how many; null when none is kept. */
export function resumedPicture(
  device: GPUDevice,
  keys: readonly string[],
): { picture: Picture; done: number } | null {
  const found = drawnSoFar<Picture>(keys);
  return found
    ? { picture: copyOfPicture(device, found.value), done: found.done }
    : null;
}

/** Keeps what `picture` holds, all the strokes of `keys` painted (from `from` on, `resumedPicture`'s `done`). */
export function keepPicture(
  device: GPUDevice,
  keys: readonly string[],
  from: number | null,
  picture: Picture,
) {
  if (keys.length < 2 || from === keys.length - 1) return;
  const kept = copyOfPicture(device, picture);
  keepDrawn(keys, from, kept, pictureBytes(kept), (each) =>
    closePicture(device, each),
  );
}
