import type { Line } from '../core/types';
import {
  boundsOf,
  clipBox,
  type LevelPixels,
  type PixelBox,
  type Pixels,
} from './pixels';
import {
  alphaMiddle,
  isFlatPlane,
  movedAlpha,
  type PixelPoint,
  planeMover,
} from './plane';

/*
 * The Patch layer's area (its mask's alpha, 0–255, over the whole picture)
 * moved, cut to a box and shown through, for both engines: bytes for the
 * 8-bit one, floats (unrounded) for the GPU one. Pure.
 */

/** Mask alpha (0–255) above which a pixel is patched; its soft edge fades in. */
export const PATCHED = 4;

/** An alpha the area's kind holds, the same length. */
const like = <T extends Uint8Array | Float32Array>(alpha: T, length: number) =>
  new (alpha.constructor as new (length: number) => T)(length);

/** The mask's alpha moved by (dx, dy) whole pixels: clear where nothing comes. */
export function shiftedAlpha<T extends Uint8Array | Float32Array>(
  alpha: T,
  width: number,
  height: number,
  dx: number,
  dy: number,
): T {
  const out = like(alpha, alpha.length);
  for (let y = Math.max(0, dy); y < Math.min(height, height + dy); y++) {
    const from = (y - dy) * width;
    for (let x = Math.max(0, dx); x < Math.min(width, width + dx); x++) {
      out[y * width + x] = alpha[from + x - dx];
    }
  }
  return out;
}

/**
 * Where the area is patched, as 1s. A loop, not `Uint8Array.from` with a
 * function, which calls it for each of a whole picture's pixels from a
 * plain array it makes first: 3 s at 24 MP.
 */
export function holeOf(alpha: Uint8Array | Float32Array): Uint8Array {
  const hole = new Uint8Array(alpha.length);
  for (let i = 0; i < hole.length; i++) hole[i] = alpha[i] > PATCHED ? 1 : 0;
  return hole;
}

/** The part of a whole-picture array in a box. */
export function cropOf<T extends Uint8Array | Float32Array>(
  values: T,
  width: number,
  box: PixelBox,
): T {
  const out = like(values, box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (y + box.y) * width + box.x;
    out.set(values.subarray(from, from + box.width), y * box.width);
  }
  return out;
}

/** `pixels` shown with the box's part of `alpha`, nothing else: bytes rounded, levels not. */
export function throughAlpha<T extends Pixels | LevelPixels>(
  pixels: T,
  alpha: Uint8Array | Float32Array,
): T {
  const data = pixels.data.slice();
  const round = data instanceof Float32Array ? (v: number) => v : Math.round;
  for (let i = 0; i < alpha.length; i++) {
    data[i * 4 + 3] = round((data[i * 4 + 3] * alpha[i]) / 255);
  }
  return { ...pixels, data };
}

/** Larger areas leave too little to fill them from. */
const MOST = 0.5;
/** How far around a moved-from area the fill takes texture, in times its size. */
const AROUND = 2;

const padded = (box: PixelBox, by: number): PixelBox => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

/** What the Patch layer reads of its settings to plan a patch. */
export type PatchSettings = {
  mode: string;
  byX: number;
  byY: number;
  planeTop: Line;
  planeBottom: Line;
};

/**
 * Where a patch lands (`landing`, the area moved when it moves or copies)
 * and where the picture is read for it: `take` pixels from each landed
 * pixel, or along the plane (Vanishing Point) by `mover`, from the area's
 * middle, growing or shrinking as the plane does there.
 */
export function patchPlan<T extends Uint8Array | Float32Array>(
  area: T,
  width: number,
  height: number,
  settings: PatchSettings,
) {
  const short = Math.min(width, height);
  const dx = Math.round((settings.byX / 100) * short);
  const dy = Math.round((settings.byY / 100) * short);
  const moving = settings.mode !== 'patch';
  const plane = { top: settings.planeTop, bottom: settings.planeBottom };
  const middle = isFlatPlane(plane) ? null : alphaMiddle(area, width);
  const there: PixelPoint | null = middle && [middle[0] + dx, middle[1] + dy];
  const mover =
    middle && there
      ? moving
        ? planeMover(plane, middle, there, width, height)
        : planeMover(plane, there, middle, width, height)
      : null;
  const landing = !moving
    ? area
    : mover
      ? movedAlpha(area, width, height, mover)
      : shiftedAlpha(area, width, height, dx, dy);
  const take = moving ? { dx: -dx, dy: -dy } : { dx, dy };
  return { landing, take, mover };
}

/**
 * Where a moved area was, to fill (`hole`, over the whole picture), and
 * the box the fill takes its texture from around it; null when the area
 * is clear. Throws when the area is too large to fill from what is left.
 */
export function filledBox(
  area: Uint8Array | Float32Array,
  width: number,
  height: number,
): { hole: Uint8Array; box: PixelBox } | null {
  const hole = holeOf(area);
  const bounds = boundsOf(hole, width, height);
  if (!bounds) return null;
  let count = 0;
  for (const inside of hole) count += inside;
  if (count > width * height * MOST) {
    throw new Error(
      'The area to move is too large. Move at most half the picture.',
    );
  }
  const room = Math.ceil(Math.max(bounds.width, bounds.height) * AROUND);
  const box = clipBox(padded(bounds, room), width, height);
  return box && { hole, box };
}

/** Where the patch lands (`hole`) and its box with a pixel of the picture around it, to meet; null when clear. */
export function landedBox(
  landing: Uint8Array | Float32Array,
  width: number,
  height: number,
): { hole: Uint8Array; box: PixelBox } | null {
  const hole = holeOf(landing);
  const bounds = boundsOf(hole, width, height);
  const box = bounds && clipBox(padded(bounds, 2), width, height);
  return box && { hole, box };
}
