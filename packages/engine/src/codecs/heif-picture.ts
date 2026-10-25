import { cicpSpace, hdrToLinear, isHdrTransfer } from '../color/cicp';
import type { FloatPicture } from './float-picture';
import type { HeifInfo, HeifTransform } from './heif-file';

/*
 * A HEIF file's main picture (HEIC, AVIF) at its own depth, 10 and 12 bits
 * as phones and cameras write HDR (docs/high-bit-pipeline.md, P2): the
 * decoder (libheif for HEVC, libavif for AV1, from the CDN) turns the
 * samples into RGB at the file's depth; here they become floats in the
 * file's colors, turned and mirrored as the file says when the decoder
 * did not. PQ and HLG come in as linear light with SDR white at 1, the
 * light above it past 1 (`color/cicp.ts`); an SDR picture keeps its
 * transfer, its ICC profile or named primaries to bring it into the
 * working space (`toWorkingSpace`). Pure.
 */

/** What a HEIF decoder gives: RGBA row by row, each sample 0–`max`, alpha straight. */
export type HeifSamples = {
  width: number;
  height: number;
  data: Uint16Array;
  /** The top sample: 2^bits − 1. */
  max: number;
  /** The decoder applied the file's turns and mirrors itself (libheif does, libavif doesn't). */
  transformed: boolean;
};

/** Decodes a HEIF file's main picture at its own depth (`info.bits`). */
export type HeifDecode = (
  bytes: Uint8Array,
  info: HeifInfo,
) => Promise<HeifSamples>;

/** The decoded samples as a float picture in the file's colors. */
export function heifPicture(
  samples: HeifSamples,
  info: HeifInfo,
): FloatPicture {
  const { max } = samples;
  let width = samples.width;
  let height = samples.height;
  let data: Float32Array = new Float32Array(width * height * 4);
  const scale = 1 / max;
  for (let i = 0; i < data.length; i++) data[i] = samples.data[i] * scale;
  if (!samples.transformed) {
    for (const transform of info.transforms) {
      ({ width, height, data } = transformed(width, height, data, transform));
    }
  }
  const picture: FloatPicture = { width, height, data, bits: info.bits };
  const { cicp, icc } = info;
  if (cicp && isHdrTransfer(cicp.transfer)) {
    hdrToLinear(data, cicp);
    const space = cicpSpace(cicp);
    if (space) picture.space = space;
    picture.linear = true;
  } else if (icc) {
    picture.profile = icc;
  } else if (cicp) {
    const space = cicpSpace(cicp);
    if (space) picture.space = space;
  }
  return picture;
}

/** RGBA floats turned (quarters anticlockwise) or mirrored. */
function transformed(
  width: number,
  height: number,
  data: Float32Array,
  transform: HeifTransform,
): { width: number; height: number; data: Float32Array } {
  const quarters = transform.kind === 'turn' ? transform.quarters & 3 : 0;
  if (transform.kind === 'turn' && quarters === 0) {
    return { width, height, data };
  }
  const sideways = quarters === 1 || quarters === 3;
  const w = sideways ? height : width;
  const h = sideways ? width : height;
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let tx: number;
      let ty: number;
      if (transform.kind === 'mirror') {
        tx = transform.axis === 1 ? width - 1 - x : x;
        ty = transform.axis === 0 ? height - 1 - y : y;
      } else if (quarters === 1) {
        tx = y;
        ty = width - 1 - x;
      } else if (quarters === 2) {
        tx = width - 1 - x;
        ty = height - 1 - y;
      } else {
        tx = height - 1 - y;
        ty = x;
      }
      const from = (y * width + x) * 4;
      const to = (ty * w + tx) * 4;
      out[to] = data[from];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from + 2];
      out[to + 3] = data[from + 3];
    }
  }
  return { width: w, height: h, data: out };
}
