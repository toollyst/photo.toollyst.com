import { boxOn } from '@photo/editor';
import type { Size } from '@photo/engine';

import { pictureUnder } from './drag-on-stage';

/** The part of the photo on the stage, in its pixels, and how large one of them shows. */
export function seenOf(part: Element, frame: Size) {
  const picture = boxOn(pictureUnder(part));
  const stage = boxOn(part.closest('[data-stage]') ?? part);
  if (!picture.width || !picture.height) return null;
  const scale = picture.width / frame.width;
  const left = Math.max(picture.left, stage.left);
  const top = Math.max(picture.top, stage.top);
  const right = Math.min(picture.right, stage.right);
  const bottom = Math.min(picture.bottom, stage.bottom);
  if (right <= left || bottom <= top) return null;
  return {
    scale,
    seen: {
      x: (left - picture.left) / scale,
      y: (top - picture.top) / scale,
      width: (right - left) / scale,
      height: (bottom - top) / scale,
    },
  };
}
