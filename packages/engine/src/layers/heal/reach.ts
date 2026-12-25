import { clipBox, type PixelBox } from '../../retouch/pixels';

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

/** Where a spot healed in `box` with a brush `brush` pixels wide looks for a source, inside the picture. */
export function areaRound(
  box: PixelBox,
  brush: number,
  width: number,
  height: number,
): PixelBox | null {
  const room = Math.ceil(brush * SEARCH);
  return clipBox(
    {
      x: box.x - room,
      y: box.y - room,
      width: box.width + 2 * room,
      height: box.height + 2 * room,
    },
    width,
    height,
  );
}
