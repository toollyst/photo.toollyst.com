/*
 * File worker only. Browsers read AVIF but none writes it from a canvas:
 * libavif with libaom, built by jSquash (Apache-2.0), from the CDN on
 * first use. One picture is one worker's for as long as it takes (a 24 MP
 * photo some seconds), so it is never the render worker's.
 */

const AVIF_URL =
  'https://cdn.jsdelivr.net/npm/@jsquash/avif@2.1.1/codec/enc/avif_enc.js';

type Encoder = {
  encode(
    levels: Uint8Array,
    width: number,
    height: number,
    options: Record<string, number | boolean>,
  ): Uint8Array | null;
};

let encoder: Promise<Encoder> | null = null;

function libavif(): Promise<Encoder> {
  encoder ??= (async () => {
    const module: {
      default: (options: { noInitialRun: boolean }) => Promise<Encoder>;
    } = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ AVIF_URL
    );
    return module.default({ noInitialRun: true });
  })().catch(() => {
    // Asked again next time: the connection may be back.
    encoder = null;
    throw new Error(
      'The AVIF encoder could not be loaded. Check your connection and try again.',
    );
  });
  return encoder;
}

/** From here up the colors keep every pixel of their own (4:4:4); below, one for two by two. */
const WHOLE_COLOR = 90;

/** RGBA bytes as an AVIF of `quality` (1–100), its see-through kept. */
export async function encodeAvif(
  levels: Uint8ClampedArray<ArrayBuffer>,
  width: number,
  height: number,
  quality: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const library = await libavif();
  const file = library.encode(
    new Uint8Array(levels.buffer, levels.byteOffset, levels.byteLength),
    width,
    height,
    {
      quality,
      qualityAlpha: -1,
      denoiseLevel: 0,
      tileColsLog2: 0,
      tileRowsLog2: 0,
      // A sixth of 6's time for a file a sixth larger.
      speed: 8,
      subsample: quality >= WHOLE_COLOR ? 3 : 1,
      chromaDeltaQ: false,
      sharpness: 0,
      tune: 0,
      enableSharpYUV: false,
      bitDepth: 8,
      lossless: false,
    },
  );
  if (!file) throw new Error('This picture can’t be made an AVIF.');
  // Out of the encoder's own memory.
  return Uint8Array.from(file);
}
