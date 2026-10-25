import type { Warp } from '../../stack/align';

/** The long side photos are lined up at: plenty for a warp, quick to find (both engines). */
export const ALIGN_SIDE = 768;

/** A warp found at a small size, for the full size (`scale` times larger). */
export const scaled = (warp: Warp, scale: number): Warp => [
  warp[0],
  warp[1],
  warp[2],
  warp[3],
  warp[4] * scale,
  warp[5] * scale,
];
