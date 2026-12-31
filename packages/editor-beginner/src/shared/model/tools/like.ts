import { AUTO_MASK_TOLERANCE, type Stroke } from '@photo/engine';
import { create } from 'zustand';

/*
 * Whether a brush reaches only what is like the color its middle goes over,
 * and what is like it: of the brush that paints and of a mask's, each for
 * itself, for this visit.
 */

export type Like = {
  on: boolean;
  /** How far apart colors may be, 1–100 (ΔE). */
  tolerance: number;
  /** Like where the stroke began, not as it goes. */
  once: boolean;
  /** Only what joins the stroke's own way. */
  joined: boolean;
};

const START: Like = {
  on: false,
  tolerance: AUTO_MASK_TOLERANCE,
  once: false,
  joined: false,
};

export type LikeTool = 'brush' | 'mask';

export const useLike = create<Readonly<Record<LikeTool, Like>>>(() => ({
  brush: START,
  mask: START,
}));

export const changeLike = (tool: LikeTool, change: Partial<Like>) =>
  useLike.setState((all) => ({ [tool]: { ...all[tool], ...change } }));

/** What a stroke of the brush has of it. */
export function likeNow(
  tool: LikeTool,
): Pick<Stroke, 'autoMask' | 'sampleOnce' | 'contiguous'> {
  const { on, tolerance, once, joined } = useLike.getState()[tool];
  if (!on) return {};
  return {
    autoMask: tolerance,
    ...(once ? { sampleOnce: true } : {}),
    ...(joined ? { contiguous: true } : {}),
  };
}
