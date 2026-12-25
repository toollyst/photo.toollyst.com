import type { Rect, Size } from '../core/types';
import type { Desk } from '../layers/define';
import { jobRunsAgain } from '../layers/refs';
import type { PixelBox } from '../retouch/pixels';
import { previewScaleOf } from './copy-sizes';
import { noteDrew } from './drew';
import { partReaches } from './part-rules';
import type { PhotoState } from './state';

/*
 * Worker only. What a layer drawing an open photo is told of it (`Desk`):
 * what the screen shows of its picture, and how to have it drawn again.
 */

/** A part of the picture `whole` on the screen (0–1 of it), out to whole pixels. */
export function pixelsOf(seen: Rect, whole: Size): PixelBox {
  const within = (at: number, size: number) =>
    Math.min(size - 1, Math.max(0, Math.floor(at * size)));
  const x = within(seen.x, whole.width);
  const y = within(seen.y, whole.height);
  const right = Math.ceil((seen.x + seen.width) * whole.width);
  const bottom = Math.ceil((seen.y + seen.height) * whole.height);
  return {
    x,
    y,
    width: Math.max(1, Math.min(whole.width, right) - x),
    height: Math.max(1, Math.min(whole.height, bottom) - y),
  };
}

/** `box` with `by` pixels more on each side, as far as the picture goes. */
export function grown(box: PixelBox, by: number, whole: Size): PixelBox {
  const x = Math.max(0, box.x - by);
  const y = Math.max(0, box.y - by);
  return {
    x,
    y,
    width: Math.min(whole.width, box.x + box.width + by) - x,
    height: Math.min(whole.height, box.y + box.height + by) - y,
  };
}

/**
 * The part of the picture after step `index` (`whole` its size) that the
 * screen's own pixels are made of; null when it is shown smaller, or what
 * is over it can't be drawn on a part: the smaller copy shows then.
 */
function seenOf(
  photo: PhotoState,
  index: number,
  whole: Size,
): PixelBox | null {
  const seen = photo.screen?.seen;
  if (!seen) return null;
  const at = photo.jobs.findIndex(({ id }) => id === seen.key);
  if (at < index) return null;
  const box = pixelsOf(seen.rect, whole);
  // A photo small enough is drawn whole, whatever is over it.
  if (!photo.size || previewScaleOf(photo.size) >= 1) return box;
  const above = partReaches(photo.jobs.slice(index + 1, at + 1), 0, whole);
  if ('blocked' in above) return null;
  return grown(
    box,
    above.reaches.reduce((sum, reach) => sum + reach, 0),
    whole,
  );
}

/** What the photo's step `index`, made from `chain`, is told of the photo as it is drawn. */
export const deskOf = (
  photo: PhotoState,
  index: number,
  chain: string,
): Desk => ({
  photo,
  chain,
  under: photo.chains[index - 1] ?? 'source',
  copyScale: photo.size ? previewScaleOf(photo.size) : 1,
  again: (box, all) => photo.screen?.redraw?.(box, all),
  seen: (whole) => seenOf(photo, index, whole),
  heavyAbove: () => photo.jobs.slice(index + 1).some(jobRunsAgain),
  drew: (picture) =>
    noteDrew(photo, photo.chains[index - 1] ?? 'source', picture),
  original: () => null,
});
