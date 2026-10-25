import type * as Engine from '@photo/engine';
import { vi } from 'vitest';

/*
 * The engine's file workers for the window's tests: `renderEngine`'s
 * Deflate as they run it, on the platform's own streams taken before any
 * test stubs them. A test stubs the window's streams to throw (`noStreams`)
 * and the window's paths still work, through these alone.
 */

const Decompression = globalThis.DecompressionStream;
const Compression = globalThis.CompressionStream;

const through = async (blob: Blob, stream: GenericTransformStream) =>
  new Response(blob.stream().pipeThrough(stream)).blob();

/** What `renderEngine` asks the file workers, with `engine`'s own codecs. */
export const fileWorkers = (engine: typeof Engine) => ({
  async inflate(file: Blob, options: { raw?: boolean; most?: number } = {}) {
    const inflated = await through(
      file,
      new Decompression(options.raw ? 'deflate-raw' : 'deflate'),
    );
    return inflated.size > (options.most ?? Number.POSITIVE_INFINITY)
      ? null
      : inflated;
  },
  async deflate(bytes: Uint8Array) {
    const blob = await through(
      new Blob([bytes as BlobPart]),
      new Compression('deflate'),
    );
    return new Uint8Array(await blob.arrayBuffer());
  },
  async decodeTiff(file: Blob) {
    return engine.decodeTiff(
      new Uint8Array(await file.arrayBuffer()),
      async (piece) =>
        new Uint8Array(
          await (
            await through(
              new Blob([piece as BlobPart]),
              new Decompression('deflate'),
            )
          ).arrayBuffer(),
        ),
    );
  },
});

class NoStream {
  constructor() {
    throw new Error('The window deflated or inflated a file.');
  }
}

/** Stubs the window's streams to throw (undone by `vi.unstubAllGlobals`). */
export function noStreams() {
  vi.stubGlobal('DecompressionStream', NoStream);
  vi.stubGlobal('CompressionStream', NoStream);
}
