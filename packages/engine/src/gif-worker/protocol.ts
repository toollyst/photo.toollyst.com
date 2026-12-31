import type { GifPlan } from '../codecs/gif';

/*
 * Messages of the GIF worker: the thread that writes one animated GIF, a
 * frame at a time (`codecs/gif.ts`), so matching colors never holds up the
 * window. One GIF is one worker's.
 */

export type GifRequest =
  | { type: 'start'; plan: GifPlan }
  /** A picture its colors are taken from. */
  | { type: 'look'; data: Uint8ClampedArray<ArrayBuffer> }
  /** The next frame, and how long it shows, in milliseconds. */
  | {
      type: 'add';
      data: Uint8ClampedArray<ArrayBuffer>;
      delay: number;
    }
  | { type: 'done' };

/** Each request is answered once it is done, in turn; `done` with the file. */
export type GifReply = { file?: Uint8Array<ArrayBuffer>; error?: string };
