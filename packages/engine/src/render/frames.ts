import { scaledCopy } from './canvas';
import { pixelsAt } from './pipeline';
import { previewAt, previewScale } from './previews';
import { sourceOf } from './sources';
import { type PhotoState, tick } from './state';

/*
 * Worker only. The pixels of one node (the source or a step) for the main
 * thread: the screen's frames and single-node exports.
 */

/**
 * The pixels of the source or a step, computed again if they were let go.
 * With `preview`, a step whose full-size result isn't ready yet gives its
 * preview instead, so the screen never waits for the full-size pass.
 */
export async function frameOf(
  photo: PhotoState,
  key: string,
  preview = false,
): Promise<ImageBitmap> {
  photo.used = tick();
  if (key === 'source') return sourceOf(photo);
  const index = photo.jobs.findIndex((job) => job.id === key);
  if (index < 0 || !(photo.steps.has(key) || photo.previews.has(key))) {
    throw new Error('This step has not been calculated yet.');
  }
  const entry = photo.steps.get(key);
  const ready = entry?.chain === photo.chains[index] && entry.bitmap;
  if (preview && !ready && previewScale(photo) < 1) {
    const node = await previewAt(photo, index, {
      live: () => !photo.dropped,
      status: () => {},
    });
    return node.bitmap;
  }
  const node = await pixelsAt(photo, index, {
    live: () => !photo.dropped,
    status: () => {},
  });
  return node.bitmap;
}

/** A copy to hand to the main thread, scaled down to `maxSide` if it is larger. */
export function copyOf(bitmap: ImageBitmap, maxSide = 0): Promise<ImageBitmap> {
  const scale = maxSide ? maxSide / Math.max(bitmap.width, bitmap.height) : 1;
  if (scale >= 1) return createImageBitmap(bitmap);
  return Promise.resolve(
    scaledCopy(
      bitmap,
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    ),
  );
}
