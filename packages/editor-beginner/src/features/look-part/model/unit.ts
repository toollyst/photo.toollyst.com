import type { Step } from '@photo/doc';
import { layerFrame, type Photo } from '@photo/editor';

/**
 * How the lengths of an appearance and its effects are said. They are kept
 * as a share (%) of the photo's shorter side, and said in its pixels; those
 * of a text are shares of its letters' size, and said as that.
 */
export type Unit = {
  name: 'px' | '%';
  /** What one of the unit is, in the % it is kept in. */
  one: number;
};

export function unitOf(photo: Photo, step: Step): Unit {
  if (step.toolId === 'layer:text') return { name: '%', one: 1 };
  const { width, height } = layerFrame(photo);
  return { name: 'px', one: 100 / Math.max(1, Math.min(width, height)) };
}

/** As it is said: whole pixels, finer for those of less than ten. */
export const said = (kept: number, { one }: Unit) => {
  const value = kept / one;
  return Math.abs(value) < 10 ? Math.round(value * 10) / 10 : Math.round(value);
};
