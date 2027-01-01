import type { PathData } from '../core/path/vector-path';
import { areaOf, contours } from './contour';
import { fitLoop } from './fit';
import { TRACE_SIDE } from './settings';

/*
 * The edge of a mask as a path, where it is half in: what a line along a
 * selection is drawn on. Pure.
 */

export type Mask = { width: number; height: number; data: Uint8Array };

/** How far the path may lie from the edge, in the pixels looked at. */
const TOLERANCE = 0.4;
/** A part smaller than this many of them is none. */
const LEAST = 4;

/** How much of each pixel is in, 0–1, of a mask made as small as `scale`. */
function fieldOf({ data, width, height }: Mask, scale: number) {
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const field = new Float32Array(w * h);
  if (w === width && h === height) {
    for (let i = 0; i < field.length; i++) field[i] = data[i] / 255;
    return { field, w, h };
  }
  const pixels = new Uint32Array(w * h);
  for (let y = 0; y < height; y++) {
    const row = Math.min(h - 1, Math.floor((y * h) / height)) * w;
    for (let x = 0; x < width; x++) {
      const at = row + Math.min(w - 1, Math.floor((x * w) / width));
      field[at] += data[y * width + x];
      pixels[at]++;
    }
  }
  for (let i = 0; i < field.length; i++) field[i] /= 255 * pixels[i];
  return { field, w, h };
}

/**
 * The edge of what is in a mask, 0–1 of it; empty when nothing is, or the
 * edge is nowhere. `within`: how far the path may lie from it, in pixels of
 * the mask (the more, the fewer its points); near enough for a line along
 * it when left out.
 */
export function maskOutline(mask: Mask, within?: number): PathData {
  const long = Math.max(mask.width, mask.height);
  // Looked at so small that a pixel of it is half of what it may be off.
  const fine = within ? 0.5 / within : 0;
  const scale = Math.min(1, Math.max(fine, TRACE_SIDE.logo / long));
  const { field, w, h } = fieldOf(mask, scale);
  const tolerance = within ? Math.max(0.25, within * scale) : TOLERANCE;
  const path: PathData = [];
  for (const loop of contours(field, w, h)) {
    if (Math.abs(areaOf(loop)) < LEAST) continue;
    const fitted = fitLoop(loop, { tolerance });
    if (!fitted) continue;
    const at = (p: { x: number; y: number }) => ({ x: p.x / w, y: p.y / h });
    path.push({
      closed: true,
      points: fitted.points.map((p) => ({
        ...at(p),
        ...(p.in ? { in: at(p.in) } : {}),
        ...(p.out ? { out: at(p.out) } : {}),
      })),
    });
  }
  return path;
}
