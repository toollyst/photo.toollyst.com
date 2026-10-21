import { dilate } from '../retouch/spot';
import { decontaminate } from '../selection/decontaminate';

/*
 * Photoshop's Layer › Matting, for a layer cut from another picture whose
 * soft edge still carries what it was cut from: Defringe gives the pixels
 * near its clear edge the colors of those farther in; Remove Black Matte
 * and Remove White Matte take back the black or white a partly clear
 * pixel was mixed with (it was drawn over it, premultiplied). Pure:
 * straight RGBA, recolored in place, its alpha as it is.
 */

export const MATTING_METHODS = ['defringe', 'black', 'white'] as const;
export type MattingMethod = (typeof MATTING_METHODS)[number];

/** Alpha (0–255) under which a pixel counts as clear for Defringe. */
const CLEAR = 1;

/**
 * Defringe: the pixels drawn within `width` pixels of where the layer is
 * clear take the colors of the nearest ones farther in.
 */
export function defringe(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  reach: number,
): void {
  const count = width * height;
  const clear = new Uint8Array(count);
  for (let p = 0; p < count; p++) clear[p] = rgba[p * 4 + 3] < CLEAR ? 1 : 0;
  const near = dilate(clear, width, height, Math.max(1, Math.round(reach)));
  // Drawn and near the edge: barely shown, for its colors to come all
  // the way from the rest drawn.
  const mask = new Uint8ClampedArray(count);
  for (let p = 0; p < count; p++) {
    mask[p] = clear[p] ? 0 : near[p] ? 1 : 255;
  }
  decontaminate(rgba, mask, width, height, 100);
}

/** Remove Black Matte or Remove White Matte: each partly clear pixel without the `matte` (0 or 255) mixed in. */
export function removeMatte(rgba: Uint8ClampedArray, matte: 0 | 255): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] / 255;
    if (alpha <= 0 || alpha >= 1) continue;
    for (let c = 0; c < 3; c++) {
      rgba[i + c] = (rgba[i + c] - matte * (1 - alpha)) / alpha;
    }
  }
}

/** One of Layer › Matting on straight RGBA, in place. `reach` is Defringe's width in pixels. */
export function matting(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  method: MattingMethod,
  reach: number,
): void {
  if (method === 'defringe') defringe(rgba, width, height, reach);
  else removeMatte(rgba, method === 'black' ? 0 : 255);
}
