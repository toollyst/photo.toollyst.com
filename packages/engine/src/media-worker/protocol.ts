import type { Size } from '../core/types';
import type { MixPiece } from '../media/mix';
import type { Stereo } from '../media/pcm';

/*
 * Messages of the media worker: the thread video and sound files are read
 * on. A file is opened once under a number of the window's; frames are
 * asked for along a lane of it (one that plays, one that is looked
 * through), sound as a mix of several.
 */

/** What is in a video or sound file. */
export type MediaInfo = {
  /** Seconds, of what is longest in it. */
  duration: number;
  /** Its picture, upright; null: it has none. */
  video: (Size & { fps: number; codec: string }) | null;
  /** Its sound; null: it has none, or none this device plays (`mute`). */
  sound: { channels: number; rate: number; codec: string } | null;
  /** A sound it has that this device can't play, by its codec's name. */
  mute?: string;
};

export type MediaRequest =
  | { type: 'open'; id: number; file: number; blob: Blob }
  | { type: 'close'; file: number }
  /** The picture at `at` seconds: none back where it is the one from `have`. */
  | {
      type: 'frame';
      id: number;
      file: number;
      lane: number;
      at: number;
      /** When the picture the lane gave last is from. */
      have: number | null;
      /** As large as it is needed at the most; its own size when left out. */
      size?: Size;
      /** The nearest before that is quick to get will do. */
      near?: boolean;
    }
  | { type: 'end-lane'; lane: number }
  | {
      type: 'mix';
      mix: number;
      tracks: readonly { file: number; piece: MixPiece }[];
    }
  | { type: 'sound'; id: number; mix: number; from: number; count: number }
  | { type: 'end-mix'; mix: number }
  /** How loud a file's sound is all along, a part at a time. */
  | { type: 'peaks'; id: number; file: number }
  | { type: 'end-peaks'; id: number };

/** A picture of a video: when it is from, and its pixels unless it is the one the lane has. */
export type MediaFrame = { at: number; picture: ImageBitmap | null };

export type MediaReply =
  | { id: number; value: MediaInfo | MediaFrame | Stereo | null }
  /** Peaks so far: these from `from` on. */
  | { id: number; from: number; peaks: Uint8Array<ArrayBuffer> }
  | { id: number; error: string; codec?: string };
