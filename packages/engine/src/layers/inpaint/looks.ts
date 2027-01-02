import type { PixelBox } from '../../retouch/pixels';

/*
 * What of the picture a part of a hole is filled from, for both engines
 * and for the document, which keeps holes that would look at each other on
 * layers of their own. Pure.
 */

/**
 * How far round each part the model looks, in times its longer side: close,
 * as Photoshop's Remove picks its own context, so the part is filled at
 * nearly its own size from what touches it (wider, the crop is shrunk to
 * the model's 512 and the fill comes back soft). `around` is the texture
 * fill's.
 */
const MODEL_AROUND = 0.6;

/**
 * What the model sees of a `width` × `height` picture to fill a part whose
 * box is `box`: a square around it, moved (not cut) to stay on the picture
 * where it can, so the picture isn't stretched on the way in. It may reach
 * past the picture's edges.
 */
export function modelLooks(
  box: PixelBox,
  width: number,
  height: number,
): PixelBox {
  const longer = Math.max(box.width, box.height);
  const side = longer + 2 * Math.ceil(longer * MODEL_AROUND);
  const place = (start: number, length: number, most: number) =>
    Math.max(0, Math.min(most - side, start + length / 2 - side / 2));
  return {
    x: Math.round(place(box.x, box.width, width)),
    y: Math.round(place(box.y, box.height, height)),
    width: side,
    height: side,
  };
}

/** What the smooth fill reads of the picture round a part: its edge, and the grain near it. */
export const smoothLooks = (box: PixelBox): PixelBox => ({
  x: box.x - SMOOTH_ROOM,
  y: box.y - SMOOTH_ROOM,
  width: box.width + 2 * SMOOTH_ROOM,
  height: box.height + 2 * SMOOTH_ROOM,
});
const SMOOTH_ROOM = 12;

/** What is read round a place a reflection is taken off: how sharp what is at its edge is. */
export const reflectionLooks = (box: PixelBox): PixelBox => {
  const room = Math.max(
    SMOOTH_ROOM,
    Math.ceil(Math.max(box.width, box.height) / 12),
  );
  return {
    x: box.x - room,
    y: box.y - room,
    width: box.width + 2 * room,
    height: box.height + 2 * room,
  };
};

/** Where the texture fill takes texture from for a part, `around` times its longer side each way. */
export function textureLooks(box: PixelBox, around: number): PixelBox {
  const room = Math.ceil(Math.max(box.width, box.height) * around);
  return {
    x: box.x - room,
    y: box.y - room,
    width: box.width + 2 * room,
    height: box.height + 2 * room,
  };
}

/** How far round a hole the other shot is laid right by, in times its longer side, and no less than this many pixels. */
const ROOM = 0.5;
const LEAST_ROOM = 64;

/** What is read of the picture round a part filled from another shot (`retouch/from-photos.ts`). */
export function photoLooks(box: PixelBox): PixelBox {
  const room = Math.max(
    LEAST_ROOM,
    Math.ceil(Math.max(box.width, box.height) * ROOM),
  );
  return {
    x: box.x - room,
    y: box.y - room,
    width: box.width + 2 * room,
    height: box.height + 2 * room,
  };
}
