import type { Size } from '../core/types';
import type { LiveBend, LiveView } from '../warp/live';
import type { ReadBox } from '../warp/read';

/*
 * What the window and the warp worker say to each other: the photo as a
 * hand bends it, worked out by a thread of its own (`warp/live.ts`) and laid
 * over the stage's picture by the window. One thing is asked at a time: the
 * window sends the next once the last came.
 */

/** What shows without the bend, all of one size: handed over. */
export type WarpPictures = {
  /** Where the photo lies on them: they have the pixels of the picture the stage shows, not the screen's, so what is bent is made as small as that is, after. */
  sheet: LiveView;
  /** Where it lies on what is seen, in the screen's pixels. */
  view: LiveView;
  size: Size;
  base: ImageBitmap;
  /** On a layer: as solid as it is there, and what shows without it. */
  solid?: ImageBitmap;
  under?: ImageBitmap;
  /** Someone who moves alone, by how solid it is where they are: what is behind them stays. */
  person?: ImageBitmap;
  /** How much of each place may be bent, by how solid it is there. */
  within?: ImageBitmap;
};

export type WarpWorkerRequest =
  /** `seen`: what the pictures drawn of these are told by. */
  | { type: 'picture'; seen: number; pictures: WarpPictures }
  | {
      type: 'bend';
      id: number;
      bend: LiveBend;
      /** The hand goes on: as soon as it can, coarser when that is a lot. */
      moving: boolean;
      /** All that is bent, not only what came since. */
      all: boolean;
      /** The color of what is held; null: it isn't seen. */
      tint: string | null;
    };

/** What of the view is another picture now. */
export type WarpDrawn = {
  /** Of which pictures it is, as they were handed over. */
  seen: number;
  box: ReadBox;
  /** One of the pictures' pixels was read for so many of them, each way. */
  every: number;
  /** It, in that box: handed over. */
  picture: ImageBitmap;
};

export type WarpWorkerMessage = {
  type: 'drawn';
  id: number;
  drawn: WarpDrawn | null;
  /** All that is held where it is, over the whole photo, in its color; null: nothing is; left out: as it was. */
  held?: ImageBitmap | null;
  /** How long it took, in ms. */
  took: number;
};
