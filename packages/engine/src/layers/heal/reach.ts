/*
 * How far healing reaches, the same in both engines (`render.ts`,
 * `gpu.ts`).
 */

/** Pixels around the stroke whose color the healing meets. */
export const EDGE = 2;
/** Brush alpha (0–255) at or below which a pixel is left as it is. */
export const FAINT = 2;
/** How far spot healing looks for a source, in brush sizes each way. */
export const SEARCH = 4;
