import type { HeifInfo } from '../codecs/heif-file';
import type { HeifSamples } from '../codecs/heif-picture';

/*
 * Worker only. The decoders of HEIF files at their own depth (10 and 12
 * bits; docs/high-bit-pipeline.md, P2), loaded from jsDelivr the first
 * time one is opened, pinned:
 * - HEVC (HEIC from a phone): libheif (LGPL-3.0) with libde265, built to
 *   WebAssembly by libheif-js (MIT), the build with the WebAssembly inside
 *   (about 1.4 MB). Its own bindings (libheif's `heif_emscripten.h`) decode
 *   to 16-bit RGBA, libheif turning and mirroring as the file says.
 * - AV1 (AVIF): libavif with dav1d, built by jSquash (Apache-2.0): its
 *   decoder's module (35 KB), which fetches its WebAssembly (1.2 MB) from
 *   beside it. It gives RGBA at the depth asked for; it leaves the file's
 *   turns and mirrors to us.
 * Each turns the samples into RGB by the file's matrix and range; the
 * picture's colors are read from the file's boxes (`codecs/heif-file.ts`).
 */

const LIBHEIF_URL =
  'https://cdn.jsdelivr.net/npm/libheif-js@1.19.8/libheif-wasm/libheif-bundle.mjs';
const AVIF_URL =
  'https://cdn.jsdelivr.net/npm/@jsquash/avif@2.1.1/codec/dec/avif_dec.js';

/** An embind enum value, or libheif's error (`code` Ok when there is none). */
type Heif = {
  heif_context_alloc(): unknown;
  heif_context_free(context: unknown): void;
  heif_context_read_from_memory(
    context: unknown,
    bytes: Uint8Array,
  ): { code: unknown; message?: string };
  heif_js_context_get_primary_image_handle(context: unknown): unknown;
  heif_image_handle_release(handle: unknown): void;
  heif_js_decode_image2(
    handle: unknown,
    colorspace: unknown,
    chroma: unknown,
  ): {
    code?: unknown;
    image?: unknown;
    channels?: {
      id: unknown;
      width: number;
      height: number;
      stride: number;
      bits_per_pixel: number;
      data: Uint8Array;
    }[];
  } | null;
  heif_image_release(image: unknown): void;
  heif_error_code: { heif_error_Ok: unknown };
  heif_colorspace: { heif_colorspace_RGB: unknown };
  heif_chroma: { heif_chroma_interleaved_RRGGBBAA_LE: unknown };
  heif_channel: { heif_channel_interleaved: unknown };
};

type Avif = {
  decode(
    bytes: Uint8Array,
    bits: number,
  ): { width: number; height: number; data: Uint16Array } | null;
};

let heif: Promise<Heif> | null = null;
let avif: Promise<Avif> | null = null;

/** Loads once; a failed load is tried again next time (the connection may be back). */
function once<T>(load: () => Promise<T>, forget: () => void): Promise<T> {
  const loading = load();
  loading.catch(forget);
  return loading;
}

function libheif(): Promise<Heif> {
  heif ??= once(
    async () => {
      const module: { default: () => Heif | Promise<Heif> } = await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ LIBHEIF_URL
      );
      return module.default();
    },
    () => {
      heif = null;
    },
  );
  return heif;
}

function libavif(): Promise<Avif> {
  avif ??= once(
    async () => {
      const module: {
        default: (options: { noInitialRun: boolean }) => Promise<Avif>;
      } = await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ AVIF_URL
      );
      return module.default({ noInitialRun: true });
    },
    () => {
      avif = null;
    },
  );
  return avif;
}

/** A HEVC picture by libheif: 16-bit little-endian RGBA, the file's turns applied. */
async function decodeHevc(bytes: Uint8Array): Promise<HeifSamples> {
  const lib = await libheif();
  const context = lib.heif_context_alloc();
  if (!context) throw new Error('The HEIC decoder did not start.');
  try {
    const read = lib.heif_context_read_from_memory(context, bytes);
    if (read.code !== lib.heif_error_code.heif_error_Ok) {
      throw new Error(read.message || 'This HEIC file can’t be read.');
    }
    const handle = lib.heif_js_context_get_primary_image_handle(context);
    if (!handle || (handle as { code?: unknown }).code) {
      throw new Error('This HEIC file has no picture.');
    }
    try {
      const image = lib.heif_js_decode_image2(
        handle,
        lib.heif_colorspace.heif_colorspace_RGB,
        lib.heif_chroma.heif_chroma_interleaved_RRGGBBAA_LE,
      );
      if (!image || image.code || !image.channels) {
        throw new Error('This HEIC picture can’t be decoded.');
      }
      try {
        const plane = image.channels.find(
          (channel) => channel.id === lib.heif_channel.heif_channel_interleaved,
        );
        if (!plane) throw new Error('This HEIC picture can’t be decoded.');
        const { width, height, stride } = plane;
        const data = new Uint16Array(width * height * 4);
        const words = new DataView(
          plane.data.buffer,
          plane.data.byteOffset,
          plane.data.byteLength,
        );
        for (let y = 0; y < height; y++) {
          const row = y * stride;
          for (let k = 0; k < width * 4; k++) {
            data[y * width * 4 + k] = words.getUint16(row + k * 2, true);
          }
        }
        return {
          width,
          height,
          data,
          max: 2 ** plane.bits_per_pixel - 1,
          transformed: true,
        };
      } finally {
        lib.heif_image_release(image.image);
      }
    } finally {
      lib.heif_image_handle_release(handle);
    }
  } finally {
    lib.heif_context_free(context);
  }
}

/** An AV1 picture by libavif, at the file's depth; its turns are left to apply. */
async function decodeAv1(
  bytes: Uint8Array,
  info: HeifInfo,
): Promise<HeifSamples> {
  const lib = await libavif();
  const bits = Math.min(16, Math.max(10, info.bits));
  const image = lib.decode(bytes, bits);
  if (!image) throw new Error('This AVIF picture can’t be decoded.');
  return {
    width: image.width,
    height: image.height,
    data: image.data,
    max: 2 ** bits - 1,
    transformed: false,
  };
}

/** A HEIF file's main picture at its own depth, by its codec's decoder. */
export function decodeHeifSamples(
  bytes: Uint8Array,
  info: HeifInfo,
): Promise<HeifSamples> {
  return info.codec === 'hevc' ? decodeHevc(bytes) : decodeAv1(bytes, info);
}
