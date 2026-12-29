import type { Size } from '@photo/engine';

import {
  pictureUnder,
  pixelAt,
  type XY,
} from '../../../shared/lib/drag-on-stage';

/** How near (CSS px) a press takes a point, a handle or a line: a finger's place is 44 across. */
export const REACH = { mouse: 8, finger: 22 };
/** How near one lands on something. */
export const LANDS = { mouse: 6, finger: 12 };
/** How far a press goes before it is a drag. */
export const SLOP = { mouse: 3, finger: 8 };

/** A press on the photo: where, in its pixels, and how far those reaches are there. */
export function pressAt(
  event: {
    clientX: number;
    clientY: number;
    pointerType: string;
    currentTarget: EventTarget;
  },
  frame: Size,
) {
  const by = event.pointerType === 'touch' ? 'finger' : 'mouse';
  const picture = pictureUnder(event.currentTarget as Element);
  const box = picture.getBoundingClientRect();
  const px = frame.width / box.width;
  /** Where a place of the screen is, wherever the photo is by then. */
  const at = (client: { clientX: number; clientY: number }): XY =>
    pixelAt(picture.getBoundingClientRect(), frame, {
      x: client.clientX,
      y: client.clientY,
    });
  return {
    at: at(event),
    place: at,
    finger: by === 'finger',
    reach: REACH[by] * px,
    lands: LANDS[by] * px,
    slop: SLOP[by],
  };
}
