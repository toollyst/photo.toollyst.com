import type { PackedDecode, PackedSamples } from '../codecs/jp2-file';
import type { PictureDecoders } from '../codecs/opened-file';
import { importCode } from '../core/import-code';
import { sha256 } from '../models/fetch';

/*
 * Worker only. Decoders of the picture files the browser doesn't read,
 * from jsDelivr the first time one is opened, pinned:
 * - JPEG XL: jxl-oxide (MIT or Apache-2.0), 1.7 MB. It gives a PNG at the
 *   file's own depth, turned as the file says.
 * - JPEG 2000: OpenJPEG (BSD) built by Cornerstone (MIT), 0.3 MB.
 * - JPEG-LS, which only DICOM files hold: CharLS (BSD) built by them too.
 * Their WebAssembly is checked against its SHA-256 before it runs.
 */

const JXL = {
  code: 'https://cdn.jsdelivr.net/npm/jxl-oxide-wasm@0.12.6/jxl_oxide_wasm.js',
  wasm: 'https://cdn.jsdelivr.net/npm/jxl-oxide-wasm@0.12.6/jxl_oxide_wasm_bg.wasm',
  hash: '3336f3abd4a04fccc437e7a84f12d4b63c12f302044110867f99be14c4c75a69',
};
const JP2 = {
  code: 'https://cdn.jsdelivr.net/npm/@cornerstonejs/codec-openjpeg@1.3.7/dist/openjpegwasm_decode.js',
  wasm: 'https://cdn.jsdelivr.net/npm/@cornerstonejs/codec-openjpeg@1.3.7/dist/openjpegwasm_decode.wasm',
  hash: '5aff4e65444480a402898fe7369a9d2bc77e8181f858fc0d10150b2dabf07dee',
};
const JLS = {
  code: 'https://cdn.jsdelivr.net/npm/@cornerstonejs/codec-charls@1.2.8/dist/charlswasm_decode.js',
  wasm: 'https://cdn.jsdelivr.net/npm/@cornerstonejs/codec-charls@1.2.8/dist/charlswasm_decode.wasm',
  hash: '7e3696ecffee534d7c188ff91790812710c0a267fcbf78620b19da6bc78979f4',
};

/** Loads once; a failed load is tried again next time (the connection may be back). */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | null = null;
  return () => {
    loading ??= load();
    loading.catch(() => {
      loading = null;
    });
    return loading;
  };
}

async function wasmOf({ wasm, hash }: { wasm: string; hash: string }) {
  const response = await fetch(wasm);
  if (!response.ok) throw new Error(`${wasm}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if ((await sha256(bytes)) !== hash) {
    throw new Error(`${wasm} is not the file it pins (SHA-256).`);
  }
  return bytes;
}

type Jxl = {
  default: (from: { module_or_path: Uint8Array }) => Promise<unknown>;
  JxlImage: new () => {
    feedBytes(bytes: Uint8Array): number;
    tryInit(): boolean;
    render(): {
      iccProfile: Uint8Array;
      encodeToPng(): Uint8Array;
    };
    free(): void;
  };
};

const jxl = once(async () => {
  const [module, wasm] = await Promise.all([
    importCode<Jxl>(JXL.code),
    wasmOf(JXL),
  ]);
  await module.default({ module_or_path: wasm });
  return module;
});

/** What Cornerstone's builds of a codec have alike. */
type Codec = {
  getEncodedBuffer(length: number): Uint8Array;
  decode(): void;
  getDecodedBuffer(): Uint8Array;
  getFrameInfo(): {
    width: number;
    height: number;
    bitsPerSample: number;
    componentCount: number;
    isSigned?: boolean;
  };
  delete(): void;
};
type Codecs = Record<string, new () => Codec>;
type MakeCodecs = (options: { wasmBinary: Uint8Array }) => Promise<Codecs>;

/** One at a time: each tells `define` what it is, as AMD modules do, and nothing says whose word it was. */
let telling: Promise<unknown> = Promise.resolve();

function amdModule(url: string): Promise<MakeCodecs> {
  const scope = globalThis as { define?: unknown };
  const load = async () => {
    let told: MakeCodecs | null = null;
    scope.define = Object.assign(
      (_: unknown, make: () => MakeCodecs) => {
        told = make();
      },
      { amd: true },
    );
    try {
      await importCode(url);
    } finally {
      scope.define = undefined;
    }
    if (!told) throw new Error(`${url} says nothing of itself.`);
    return told as MakeCodecs;
  };
  const mine = telling.then(load, load);
  telling = mine.catch(() => {});
  return mine;
}

/** A codec's decoder: packed bytes in, its samples out as they are. */
function packedDecoder(files: typeof JP2, name: string): PackedDecode {
  const codecs = once(async () => {
    const [make, wasmBinary] = await Promise.all([
      amdModule(files.code),
      wasmOf(files),
    ]);
    return make({ wasmBinary });
  });
  return async (bytes) => {
    const decoder = new (await codecs())[name]();
    try {
      decoder.getEncodedBuffer(bytes.length).set(bytes);
      decoder.decode();
      const {
        width,
        height,
        bitsPerSample: bits,
        componentCount: channels,
        isSigned: signed = false,
      } = decoder.getFrameInfo();
      // Its memory's own: copied before it goes.
      const own = decoder.getDecodedBuffer().slice();
      const data =
        bits <= 8
          ? signed
            ? new Int8Array(own.buffer)
            : own
          : signed
            ? new Int16Array(own.buffer)
            : new Uint16Array(own.buffer);
      if (!width || data.length < width * height * channels) {
        throw new Error('This picture can’t be decoded.');
      }
      return { width, height, channels, bits, signed, data } as PackedSamples;
    } catch (error) {
      // What WebAssembly throws is a number, or an object with no words.
      throw error instanceof Error && error.message
        ? error
        : new Error('This picture can’t be decoded.');
    } finally {
      decoder.delete();
    }
  };
}

export const pictureDecoders: Omit<PictureDecoders, 'heif'> = {
  async jxl(bytes) {
    const { JxlImage } = await jxl();
    const image = new JxlImage();
    try {
      image.feedBytes(bytes);
      if (!image.tryInit()) throw new Error('This JPEG XL file is not whole.');
      const made = image.render();
      const icc = made.iccProfile;
      // It is let go of with this.
      return { png: made.encodeToPng(), ...(icc.length ? { icc } : {}) };
    } catch (error) {
      throw error instanceof Error
        ? error
        : new Error(`This JPEG XL file can’t be read: ${String(error)}`);
    } finally {
      image.free();
    }
  },
  jp2: packedDecoder(JP2, 'J2KDecoder'),
  jls: packedDecoder(JLS, 'JpegLSDecoder'),
  async jpeg(bytes) {
    const picture = await createImageBitmap(
      new Blob([bytes as BlobPart], { type: 'image/jpeg' }),
    );
    const { width, height } = picture;
    const context = new OffscreenCanvas(width, height).getContext('2d');
    if (!context) throw new Error('Canvas is not available');
    context.drawImage(picture, 0, 0);
    picture.close();
    return {
      width,
      height,
      data: context.getImageData(0, 0, width, height).data,
    };
  },
};
