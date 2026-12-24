import type { Line } from '../core/types';
import {
  type BoxValues,
  boundsOf,
  clipBox,
  type LevelPixels,
  type PixelBox,
  type Pixels,
  valuesIn,
} from './pixels';
import {
  alphaMiddle,
  isFlatPlane,
  type Mover,
  movedAlpha,
  movedAlphaIn,
  type PixelPoint,
  planeMover,
} from './plane';

/*
 * The Patch layer's area (its mask's alpha, 0–255) moved, cut to a box and
 * shown through. The 8-bit engine works on bytes over the whole picture
 * (`patchPlan`, `filledBox`, `landedBox`), the GPU one on what is drawn of
 * the area alone, in the box it is in (`patchOffset`, `aroundHole`,
 * `landedHole`, `movedArea`): the same holes and boxes. Pure.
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

/** The error of an area too large to fill from what is left. */
function checkFillable(count: number, width: number, height: number) {
  if (count > width * height * MOST) {
    throw new Error(
      'The area to move is too large. Move at most half the picture.',
    );
  }
}

/** The box a hole in `bounds` takes its texture from. */
const textureBox = (bounds: PixelBox, width: number, height: number) =>
  clipBox(
    padded(bounds, Math.ceil(Math.max(bounds.width, bounds.height) * AROUND)),
    width,
    height,
  );

/** The box a patch landing in `bounds` is worked out in: a pixel or two of the picture round it, to meet. */
const landingBox = (bounds: PixelBox, width: number, height: number) =>
  clipBox(padded(bounds, 2), width, height);

/** What the Patch layer reads of its settings to plan a patch. */
export type PatchSettings = {
  mode: string;
  byX: number;
  byY: number;
  planeTop: Line;
  planeBottom: Line;
};

/**
 * How a patch goes on a `width` × `height` picture: whether it moves the
 * area (else what is `dx`, `dy` away comes to it), by how many pixels, and
 * how far from each landed pixel the picture is read for it (`take`).
 */
export function patchOffset(
  settings: PatchSettings,
  width: number,
  height: number,
) {
  const short = Math.min(width, height);
  const dx = Math.round((settings.byX / 100) * short);
  const dy = Math.round((settings.byY / 100) * short);
  const moving = settings.mode !== 'patch';
  return { moving, dx, dy, take: moving ? { dx: -dx, dy: -dy } : { dx, dy } };
}

const planeOf = (settings: PatchSettings) => ({
  top: settings.planeTop,
  bottom: settings.planeBottom,
});

/** Whether the patch goes along a plane (Vanishing Point), not the picture itself. */
export const alongPlane = (settings: PatchSettings) =>
  !isFlatPlane(planeOf(settings));

/**
 * Along the plane, where each landed pixel comes from: from the area's
 * `middle`, growing or shrinking as the plane does there; null for a plane
 * that can't be seen.
 */
function patchMover(
  settings: PatchSettings,
  middle: PixelPoint,
  width: number,
  height: number,
): Mover | null {
  const { moving, dx, dy } = patchOffset(settings, width, height);
  const there: PixelPoint = [middle[0] + dx, middle[1] + dy];
  const [from, to] = moving ? [middle, there] : [there, middle];
  return planeMover(planeOf(settings), from, to, width, height);
}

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
  const { moving, dx, dy, take } = patchOffset(settings, width, height);
  const middle = alongPlane(settings) ? alphaMiddle(area, width) : null;
  const mover = middle && patchMover(settings, middle, width, height);
  const landing = !moving
    ? area
    : mover
      ? movedAlpha(area, width, height, mover)
      : shiftedAlpha(area, width, height, dx, dy);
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
  checkFillable(count, width, height);
  const box = textureBox(bounds, width, height);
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
  const box = bounds && landingBox(bounds, width, height);
  return box && { hole, box };
}

/**
 * `filledBox` for a hole as it is drawn (its values in the smallest box
 * round it): the box the fill takes its texture from.
 */
export function aroundHole(
  { box, values }: BoxValues<Uint8Array>,
  width: number,
  height: number,
): PixelBox | null {
  let count = 0;
  for (let i = 0; i < values.length; i++) count += values[i];
  checkFillable(count, width, height);
  return textureBox(box, width, height);
}

/**
 * `landedBox` for a hole anywhere (its box may hang over the picture's
 * edge): what of it is on the picture, in the box it is worked out in;
 * null when none is.
 */
export function landedHole(
  hole: BoxValues<Uint8Array>,
  width: number,
  height: number,
): BoxValues<Uint8Array> | null {
  const seen = clipBox(hole.box, width, height);
  const bounds =
    seen && boundsOf(valuesIn(hole, seen), seen.width, seen.height);
  if (!bounds) return null;
  const box = landingBox(
    { ...bounds, x: bounds.x + seen.x, y: bounds.y + seen.y },
    width,
    height,
  );
  return box && { box, values: valuesIn(hole, box) };
}

/**
 * An area as it is drawn (its alpha, 0–255, in the box it is in) along the
 * plane of `settings`: where it lands (`patchPlan`'s landing, in the box it
 * can reach) and where each landed pixel comes from. Null for a plane that
 * can't be seen, or a clear area: it goes as on the picture itself.
 */
export function movedArea(
  area: BoxValues<Float32Array>,
  width: number,
  height: number,
  settings: PatchSettings,
): { landing: BoxValues<Float32Array>; mover: Mover } | null {
  const middle = alphaMiddle(area.values, area.box.width, area.box);
  const mover = middle && patchMover(settings, middle, width, height);
  if (!mover) return null;
  const { moving } = patchOffset(settings, width, height);
  return {
    landing: moving ? movedAlphaIn(area, width, height, mover) : area,
    mover,
  };
}
