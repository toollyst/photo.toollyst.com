import type { AreaMeasure, AreaPartMeasure } from '../core/measure';

/*
 * Messages of the measure worker: the thread a selection is measured on,
 * each pixel of it, a second of it on a large photo. The window starts it
 * for one selection and ends it with the answer.
 */

/** What the window hands over: the selection as straight RGBA (its alpha is what counts), and the picture under it. */
export type MeasureRequest = {
  width: number;
  height: number;
  mask: Uint8ClampedArray;
  picture: ImageBitmap | null;
  /** Whether each place it is in on its own is wanted too, none under so many pixels. */
  parts: { least: number } | null;
};

export type AreaMeasured = {
  /** All of it; null when nothing is selected. */
  whole: AreaMeasure | null;
  parts: AreaPartMeasure[];
};

export type MeasureMessage = { measured: AreaMeasured } | { error: string };
