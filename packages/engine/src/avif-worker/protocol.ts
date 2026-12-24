/*
 * Messages of the AVIF worker: the thread an AVIF is encoded on, apart
 * from the render worker, so the seconds it takes hold up no photo, and
 * apart from the window, which ends it (terminates it) when the export is
 * cancelled. The window starts it on first use (`render/avif-encoder.ts`)
 * and hands it what the render worker drew.
 */

/** Said when the encoder can't be downloaded: nothing is saved in its place. */
export const AVIF_UNAVAILABLE =
  'AVIF files are made with an encoder downloaded the first time, and it couldn’t be. Check the connection, then try again.';

/** Said when the worker stopped without saying why (its memory, most likely), or gave no file. */
export const AVIF_STOPPED =
  'The AVIF encoder stopped before it was done: the picture may be too large for it.';

/** A picture to encode: RGBA row by row, 8 or 10 bits a sample. */
export type AvifPicture = {
  width: number;
  height: number;
} & (
  | { bits: 8; data: Uint8ClampedArray<ArrayBuffer> }
  | { bits: 10; data: Uint16Array<ArrayBuffer> }
);

export type AvifJob = {
  picture: AvifPicture;
  /** 1–100. */
  quality: number;
  /** One channel is kept: the picture is gray (a gain map). */
  gray: boolean;
};

/** The window asks the AVIF worker. */
export type AvifWorkerRequest = { type: 'encode'; id: number; job: AvifJob };

/** The AVIF worker tells the window. */
export type AvifWorkerMessage = {
  type: 'reply';
  id: number;
  file?: Uint8Array<ArrayBuffer>;
  error?: string;
};
