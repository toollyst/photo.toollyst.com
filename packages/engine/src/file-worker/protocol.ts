import type {
  FloatSamples,
  FloatTiffBand,
  FloatTiffLayout,
} from '../codecs/float-tiff';

/*
 * Messages of the file workers: the threads that write and read the
 * pixels the app keeps (float TIFFs, `codecs/float-tiff.ts`), a band of
 * tiles at a time, so Deflate never holds up the render worker (RT-140),
 * and every other Deflate the window or the render worker would run on a
 * file of any size (a TIFF's strips, a ZIP's files, a PNG's or a PDF's
 * pictures). And CPU work the render worker hands out a piece at a time
 * so many pieces run at once: the stack's photos lined up, one a question.
 * The render worker asks over a port to each of them (`FilePortRequest`);
 * the window starts them and hands the ports over.
 */

/** The render worker asks, over its port. */
export type FilePortRequest =
  /**
   * A band's tiles, predicted and deflated (`deflateBand`): its floats
   * (handed over), `rows` rows of `width` × `samples`. Answers with the
   * tiles' bytes, left to right.
   */
  | {
      id: number;
      type: 'deflate';
      band: Float32Array;
      width: number;
      rows: number;
      samples: FloatSamples;
    }
  /** A band of the file read back (`inflateBand`): answers with its floats. */
  | {
      id: number;
      type: 'inflate';
      file: Blob;
      layout: FloatTiffLayout;
      band: FloatTiffBand;
    }
  /**
   * A Deflate stream of the person's file or of a piece of it (a ZIP's
   * file, a TIFF's strip) inflated (`inflateFile`): zlib, or raw Deflate
   * when `raw`, never past `most` bytes. Answers with a Blob, or its bytes
   * (handed over) when `bytes`; null past `most`. One stream can't be cut
   * in pieces: a file that has pieces asks for each.
   */
  | {
      id: number;
      type: 'unpack';
      file: Blob;
      raw: boolean;
      most?: number;
      bytes: boolean;
    }
  /** Bytes (handed over) compressed as zlib (`deflate`): answers with them. */
  | { id: number; type: 'pack'; bytes: Uint8Array<ArrayBuffer> }
  /**
   * A reference photos are lined up with (gray, `width` × `height`), by
   * `key`: worked out at once (`stack/align.ts`'s `aligner`) and kept for
   * the `align` questions with that key (the newest `REFERENCES_KEPT`);
   * answers with null.
   */
  | {
      id: number;
      type: 'reference';
      key: number;
      reference: Float32Array;
      width: number;
      height: number;
    }
  /**
   * The warp that lines `moving` (gray, the reference's size) up with
   * reference `key`, null when it is the identity as found (nothing
   * moved); fails with `REFERENCE_GONE` when the reference is not kept.
   */
  | {
      id: number;
      type: 'align';
      key: number;
      moving: Float32Array;
    }
  /**
   * An alignment of two small made-up pictures (`warmUpAligner`), once a
   * worker, so the photos lined up next do not wait for the code to
   * compile; answers with null.
   */
  | { id: number; type: 'warm' };

/** References a file worker keeps (`reference`): a merge's preview and its full size, and another photo's. */
export const REFERENCES_KEPT = 4;

/** What an `align` question for a reference not kept fails with: the reference is given again. */
export const REFERENCE_GONE = 'That reference is not kept here.';

/** The window tells a file worker. */
export type FileWorkerRequest =
  /** A port the render worker asks on. */
  | { type: 'port'; port: MessagePort }
  /**
   * For tests: the next band this worker deflates first holds its thread
   * `ms`, as a slow Deflate would, and says `holding` when it starts.
   */
  | { type: 'hold'; ms: number };

/** A file worker tells the window. */
export type FileWorkerMessage = { type: 'holding' };
