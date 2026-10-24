import type {
  FloatSamples,
  FloatTiffBand,
  FloatTiffLayout,
} from '../codecs/float-tiff';

/*
 * Messages of the file workers: the threads that write and read the
 * pixels the app keeps (float TIFFs, `codecs/float-tiff.ts`), a band of
 * tiles at a time, so Deflate never holds up the render worker (RT-140).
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
    };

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
