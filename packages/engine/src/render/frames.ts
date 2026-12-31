import type { Rect } from '../core/types';
import { scaledCopy } from './canvas';
import { pixelsAt } from './pipeline';
import { fitSide } from './screen/copy-sizes';
import { previewAt, previewScale } from './screen/previews';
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
  // A small photo has one only while a long layer under it is at work.
  const kept = photo.previews.get(key)?.chain === photo.chains[index];
  if (preview && !ready && (kept || previewScale(photo) < 1)) {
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

/**
 * A copy to hand to the main thread, of a `part` of it (shares of its size,
 * out to whole pixels) when only that is wanted, scaled down to `maxSide`
 * if it is larger.
 */
export async function copyOf(
  bitmap: ImageBitmap,
  maxSide = 0,
  part?: Rect,
): Promise<ImageBitmap> {
  if (part) {
    const left = Math.max(0, Math.floor(part.x * bitmap.width));
    const top = Math.max(0, Math.floor(part.y * bitmap.height));
    const right = Math.min(
      bitmap.width,
      Math.ceil((part.x + part.width) * bitmap.width),
    );
    const bottom = Math.min(
      bitmap.height,
      Math.ceil((part.y + part.height) * bitmap.height),
    );
    const cut = await createImageBitmap(
      bitmap,
      left,
      top,
      Math.max(1, right - left),
      Math.max(1, bottom - top),
    );
    const { width, height } = fitSide(cut, maxSide);
    if (width === cut.width && height === cut.height) return cut;
    const small = scaledCopy(cut, width, height);
    cut.close();
    return small;
  }
  const { width, height } = fitSide(bitmap, maxSide);
  if (width === bitmap.width && height === bitmap.height) {
    return createImageBitmap(bitmap);
  }
  return scaledCopy(bitmap, width, height);
}
