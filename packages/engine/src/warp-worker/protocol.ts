import type { Size } from '../core/types';
import type { LiveBend, LiveView } from '../warp/live';
import type { ReadBox } from '../warp/read';

/*
 * What the window and the warp worker say to each other: the photo as a
 * hand bends it, drawn on canvases of the stage's by a thread of its own
 * (`warp/live.ts`). One thing is asked at a time: the window sends the next
 * once the last is drawn.
 */

/** What shows without the bend, a pixel of the view each: handed over. */
export type WarpPictures = {
  view: LiveView;
  size: Size;
  base: ImageBitmap;
  /** On a layer: as solid as it is there, and what shows without it. */
  solid?: ImageBitmap;
  under?: ImageBitmap;
};

export type WarpWorkerRequest =
  /** The canvases it draws on: what is bent, and what is held where it is. */
  | { type: 'canvases'; picture: OffscreenCanvas; held: OffscreenCanvas }
  | { type: 'picture'; pictures: WarpPictures | null }
  | {
      type: 'bend';
      id: number;
      bend: LiveBend;
      /** The hand goes on: as soon as it can, coarser when that is a lot. */
      moving: boolean;
      /** All that is bent, not only what came since. */
      all: boolean;
      /** Boxes of the view something else is over: left as they are. */
      over: readonly ReadBox[];
      /** The color of what is held; null: it isn't seen. */
      tint: string | null;
    }
  /** Nothing is shown any more. */
  | { type: 'clear' };

export type WarpWorkerMessage = {
  type: 'drawn';
  id: number;
  /** How long it took, in ms, and one pixel for how many each way. */
  took: number;
  every: number;
};
