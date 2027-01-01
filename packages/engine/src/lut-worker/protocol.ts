/*
 * Messages of the LUT worker: the thread `.cube` files are read on, apart
 * from the window (a 256-point one is 453 MB of text, seconds of reading)
 * and from the render worker, whose photo goes on meanwhile. The window
 * starts it on first use (`render/lut-reader.ts`) and ends it when a read
 * is stopped.
 */

/** A `.cube` file as it was read. */
export type ReadLut = {
  /** The table's asset id, named by what it holds: the same table, the same id. */
  asset: string;
  /** The file's TITLE; empty when it has none. */
  title: string;
  /** The small table it is looked at by, as a file (`core/color/lut-small.ts`). */
  small: Uint8Array<ArrayBuffer>;
  /** The whole table, the asset's file: when asked for. */
  table?: Blob;
};

/** Colors to make a `.cube` file of: what `colorPicture` became (`core/color/lut-fit.ts`). */
export type ColorsToFit = {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  /** Points a side of the table. */
  size: number;
  title: string;
};

/** What the window asks of the LUT worker. */
export type LutAsk =
  /** `whole`: the whole table too, to put on a photo or to keep. */
  | { type: 'read'; file: Blob; whole: boolean }
  | ({ type: 'fit' } & ColorsToFit);

/** The window asks the LUT worker. */
export type LutWorkerRequest = LutAsk & { id: number };

/** The LUT worker answers; `error` is a message people can read. */
export type LutWorkerMessage =
  | { id: number; value: ReadLut | Blob }
  | { id: number; error: string };
