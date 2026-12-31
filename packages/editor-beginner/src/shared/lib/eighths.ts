import type { Size } from '@photo/engine';

import type { XY } from './stage/drag-on-stage';

/** `to` turned about `from` onto the nearest of eight ways, in the picture's pixels. */
export function toEighth(from: XY, to: XY, { width, height }: Size): XY {
  const dx = (to.x - from.x) * width;
  const dy = (to.y - from.y) * height;
  const length = Math.hypot(dx, dy);
  if (!length) return to;
  const turn = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / turn) * turn;
  // As far along that way as the hand is.
  const along = dx * Math.cos(angle) + dy * Math.sin(angle);
  return {
    x: from.x + (Math.cos(angle) * along) / width,
    y: from.y + (Math.sin(angle) * along) / height,
  };
}
