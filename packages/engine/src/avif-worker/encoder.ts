import { sha256 } from '../models/fetch';
import { AVIF_STOPPED, AVIF_UNAVAILABLE, type AvifJob } from './protocol';

/*
 * Worker only. libavif with libaom, built to WebAssembly by jSquash
 * (@jsquash/avif 2.1.1, Apache-2.0; libavif BSD-2-Clause, libaom
 * BSD-2-Clause and the Alliance for Open Media Patent License 1.0), from
 * jsDelivr the first time an AVIF is saved: no browser encodes AVIF
 * itself. The WebAssembly (3.5 MB) is checked by its SHA-256.
 */

const AVIF_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@jsquash/avif@2.1.1/codec/enc/avif_enc.wasm';
const AVIF_ENCODER_URL =
  'https://cdn.jsdelivr.net/npm/@jsquash/avif@2.1.1/codec/enc/avif_enc.js';
const AVIF_WASM_SHA256 =
  'd9f2a95164362af48558d176e619becfd49dd97b50b86c679b47100860522b3d';

/** jSquash's encoder: every option has to be given. */
export type AvifEncoderModule = {
  encode(
    data: Uint8Array,
    width: number,
    height: number,
    options: Record<string, number | boolean>,
  ): Uint8Array | null;
};

/** Of 0 (slowest, smallest) to 10: 24 MP in seconds, not minutes. */
const SPEED = 8;
/** The samples kept: one channel (4:0:0), or all of all three (4:4:4). */
const GRAY = 0;
const FULL = 3;

/** A picture as an AVIF file's bytes. */
export function encodeAvif(
  encoder: AvifEncoderModule,
  { picture, quality, gray }: AvifJob,
): Uint8Array<ArrayBuffer> {
  const { width, height, bits, data } = picture;
  const options = {
    quality,
    // As the colors.
    qualityAlpha: -1,
    denoiseLevel: 0,
    tileColsLog2: 0,
    tileRowsLog2: 0,
    speed: SPEED,
    subsample: gray ? GRAY : FULL,
    chromaDeltaQ: false,
    sharpness: 0,
    tune: 0,
    enableSharpYUV: false,
    bitDepth: bits,
    lossless: false,
  };
  let file: Uint8Array | null;
  try {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    file = encoder.encode(bytes, width, height, options);
  } catch {
    // Out of memory, most likely: its own words (an abort) say nothing.
    file = null;
  }
  if (!file) throw new Error(AVIF_STOPPED);
  // Out of the encoder's memory, which it uses again.
  return file.slice() as Uint8Array<ArrayBuffer>;
}

let loading: Promise<AvifEncoderModule> | null = null;

/** The encoder, downloaded the first time (the browser keeps it) and checked. */
export function loadAvifEncoder(): Promise<AvifEncoderModule> {
  loading ??= (async () => {
    const [glue, response]: [
      {
        default: (options: {
          noInitialRun: boolean;
          wasmBinary: Uint8Array;
        }) => Promise<AvifEncoderModule>;
      },
      Response,
    ] = await Promise.all([
      import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ AVIF_ENCODER_URL
      ),
      fetch(AVIF_WASM_URL),
    ]);
    if (!response.ok) throw new Error('download failed');
    const wasmBinary = new Uint8Array(await response.arrayBuffer());
    if ((await sha256(wasmBinary)) !== AVIF_WASM_SHA256) {
      throw new Error('not the file expected');
    }
    return glue.default({ noInitialRun: true, wasmBinary });
  })().catch(() => {
    // Let the next export try again, e.g. once the connection is back.
    loading = null;
    throw new Error(AVIF_UNAVAILABLE);
  });
  return loading;
}
