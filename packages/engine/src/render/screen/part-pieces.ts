import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import type { SeenPart } from '../protocol';

/*
 * What a screen shows of a photo at 100 % and over, in the order it is
 * drawn (`part.ts`). Where a CSS pixel shows more than one of the photo's
 * (100 % on a dense screen) that is many times what was seen of it before:
 * its middle comes first, as many of the photo's pixels as the view has CSS
 * ones, then what is round it, a piece at a time. Pure.
 */

/** Whether the same of a photo is on the screen, as large, whatever picture shows there. */
export const sameView = (a: SeenPart, b: SeenPart): boolean =>
  a.key === b.key &&
  a.rect.x === b.rect.x &&
  a.rect.y === b.rect.y &&
  a.rect.width === b.rect.width &&
  a.rect.height === b.rect.height &&
  a.room.width === b.room.width &&
  a.room.height === b.room.height;

/** A view rounded out to whole pixels has one or two more than it is long. */
const ROUNDED = 2;

/** The middle of `seen`, no larger than `room`; all of it when that is no more. */
export function middleOf(seen: PixelBox, room: Size): PixelBox {
  const along = (at: number, long: number, most: number) => {
    if (long <= most + ROUNDED) return [at, long] as const;
    const size = Math.max(1, Math.ceil(most));
    return [at + Math.floor((long - size) / 2), size] as const;
  };
  const [x, width] = along(seen.x, seen.width, room.width);
  const [y, height] = along(seen.y, seen.height, room.height);
  return { x, y, width, height };
}

/** `box` cut across its long way into pieces of no more than `most` pixels. */
function cut(box: PixelBox, most: number): PixelBox[] {
  const { x, y, width, height } = box;
  const across = width >= height;
  const long = across ? width : height;
  // As many as leave the longest of them, a pixel longer than others, small enough.
  const each = Math.max(1, Math.floor(most / (across ? height : width)));
  const count = Math.ceil(long / each);
  return Array.from({ length: count }, (_, i) => {
    const from = Math.floor((long * i) / count);
    const size = Math.floor((long * (i + 1)) / count) - from;
    return across
      ? { x: x + from, y, width: size, height }
      : { x, y: y + from, width, height: size };
  });
}

/** What of `seen` is round `middle`: above and below it, then beside it, in pieces of no more pixels than it has. */
export function piecesRound(seen: PixelBox, middle: PixelBox): PixelBox[] {
  const right = middle.x + middle.width;
  const lower = middle.y + middle.height;
  const beside = { y: middle.y, height: middle.height };
  return [
    { ...seen, height: middle.y - seen.y },
    { ...seen, y: lower, height: seen.y + seen.height - lower },
    { ...beside, x: seen.x, width: middle.x - seen.x },
    { ...beside, x: right, width: seen.x + seen.width - right },
  ]
    .filter(({ width, height }) => width > 0 && height > 0)
    .flatMap((box) => cut(box, middle.width * middle.height));
}
