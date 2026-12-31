import type { Rect, Size } from '../../core/types';
import type { Desk } from '../../layers/define';
import { jobRunsAgain } from '../../layers/refs';
import type { PixelBox } from '../../retouch/pixels';
import { previewScaleOf } from '../screen/copy-sizes';
import { boxesUnder, partReaches } from '../screen/part-rules';
import type { PhotoState } from '../state';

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
  const above = partReaches(photo.jobs.slice(index + 1, at + 1), 0, whole);
  if ('blocked' in above) {
    // A photo small enough is drawn whole, whatever is over it.
    const small = !photo.size || previewScaleOf(photo.size) >= 1;
    return small ? pixelsOf(seen.rect, whole) : null;
  }
  return boxesUnder(pixelsOf(seen.rect, above.whole), above.steps)[0];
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
  original: () => null,
});
