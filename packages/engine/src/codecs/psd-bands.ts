import { BlobParts, type FilePart } from './blob-parts';
import { type Deflater, withStreams } from './deflate';
import {
  type BandLimits,
  eachBand,
  everyAlpha,
  type FloatRows,
  partOf,
} from './float-bands';
import { curveInPlace, sample16 } from './float-picture';
import { predictFloatRow } from './float-rows';

/*
 * A deep Photoshop file's channels made from a picture's bands of rows: a
 * layer's as ZIP with prediction, a stream each; the file's own image raw,
 * a plane each. Read once for every channel of the picture, two bands out
 * at a time, what is made handed on in Blobs. Pure but for the deflater.
 */

/** Rows a band of a layer's file has (a float TIFF's tiles): bands are read in whole ones. */
const UNIT = 256;

/**
 * Channel `c` of a band (`stride` floats a pixel) as ZIP with prediction
 * packs it, before the Deflate: at 16 bits each sample the step from the
 * one before it in the row, at 32 each row's bytes as planes (most
 * significant first), then steps. Each row is on its own, so bands follow
 * each other.
 */
export function predictedPlane(
  floats: Float32Array,
  c: number,
  stride: number,
  width: number,
  rows: number,
  depth: 16 | 32,
): Uint8Array {
  const out = new Uint8Array(width * rows * (depth / 8));
  if (depth === 16) {
    let at = 0;
    for (let y = 0; y < rows; y++) {
      let before = 0;
      let p = y * width * stride + c;
      for (let x = 0; x < width; x++, p += stride, at += 2) {
        const v = sample16(floats[p]);
        const step = (v - before) & 65535;
        before = v;
        out[at] = step >> 8;
        out[at + 1] = step & 255;
      }
    }
    return out;
  }
  const row = new Float32Array(width);
  for (let y = 0; y < rows; y++) {
    const from = y * width * stride + c;
    for (let x = 0; x < width; x++) row[x] = floats[from + x * stride];
    predictFloatRow(row, out.subarray(y * width * 4, (y + 1) * width * 4), 1);
  }
  return out;
}

/** Channel `c` of a band (`stride` floats a pixel) as a deep file's raw samples, big-endian. */
export function rawPlane(
  floats: Float32Array,
  c: number,
  stride: number,
  depth: 16 | 32,
): Uint8Array {
  const step = depth / 8;
  const count = floats.length / stride;
  const out = new Uint8Array(count * step);
  const view = new DataView(out.buffer);
  for (let i = 0, p = c, at = 0; i < count; i++, p += stride, at += step) {
    if (depth === 16) view.setUint16(at, sample16(floats[p]));
    else view.setFloat32(at, floats[p]);
  }
  return out;
}

/**
 * The channels `order` (0–3: R, G, B, alpha) of `source`, each ZIP with
 * prediction, without its compression's code; `linear`: colors as linear
 * light. Each channel is one zlib stream, all fed from each band.
 */
export async function zippedChannels(
  source: FloatRows,
  order: readonly number[],
  depth: 16 | 32,
  linear: boolean,
  deflater: Deflater,
  limits: BandLimits,
): Promise<FilePart[][]> {
  const { width } = source;
  const channels = order.map(() => new BlobParts(partOf(limits)));
  await withStreams(order.length, deflater.open, async (streams) => {
    await eachBand(source, UNIT, limits, async (floats, _top, rows) => {
      if (linear) curveInPlace(floats);
      await Promise.all(
        order.map(async (c, k) => {
          const plane = predictedPlane(floats, c, 4, width, rows, depth);
          channels[k].push(await streams[k].push(plane));
        }),
      );
    });
    await Promise.all(
      streams.map(async (stream, k) => channels[k].push(await stream.finish())),
    );
  });
  return channels.map((channel) => channel.take());
}

/**
 * The first `channels` of `source` as a file's own raw image, channel
 * after channel, `work` run on each band before (to lay it over white …).
 */
export async function rawChannels(
  source: FloatRows,
  channels: number,
  depth: 16 | 32,
  limits: BandLimits,
  work: (floats: Float32Array) => void,
): Promise<FilePart[]> {
  const planes = Array.from(
    { length: channels },
    () => new BlobParts(partOf(limits)),
  );
  await eachBand(source, UNIT, limits, async (floats) => {
    work(floats);
    planes.forEach((plane, c) => {
      plane.push(rawPlane(floats, c, 4, depth));
    });
  });
  return planes.flatMap((plane) => plane.take());
}

/** A plane (one float a pixel) as a file's own raw image holds it. */
export async function rawPlaneOf(
  source: FloatRows,
  depth: 16 | 32,
  limits: BandLimits,
): Promise<Blob[]> {
  const made = new BlobParts(partOf(limits));
  await eachBand(
    source,
    UNIT,
    limits,
    async (floats) => made.push(rawPlane(floats, 0, 1, depth)),
    1,
  );
  return made.take();
}

const byte = new Uint8ClampedArray(1);

/**
 * Whether a picture is opaque as an 8-bit Photoshop file sees it: every
 * alpha 255 as a byte, so 0.999 is (unlike `rowsOpaque`). A deep file's
 * document and background layer have a transparency channel by this.
 */
export const solidInBytes = (source: FloatRows, limits: BandLimits = {}) =>
  everyAlpha(
    source,
    limits,
    (alpha) => {
      byte[0] = alpha * 255;
      return byte[0] === 255;
    },
    UNIT,
  );
