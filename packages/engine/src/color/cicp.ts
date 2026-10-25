import type { Curve, ProfileSpec } from './icc';
import { primariesOf, SRGB_CURVE, screen, type Xy } from './profiles';

/*
 * The colors a file names by ITU-T H.273's code points (an nclx box in
 * HEIF and AVIF, a video's color description): primaries and a transfer.
 * As the working space takes them: an SDR transfer as a tone curve of the
 * picture's space, and HDR (PQ, HLG) as linear light where SDR's white,
 * BT.2408's reference white of 203 cd/m², is 1, so brighter light goes
 * past 1 as extended sRGB keeps it. Pure.
 */

/** The colors an nclx box names: ITU-T H.273's code points. */
export type Cicp = {
  primaries: number;
  transfer: number;
  matrix: number;
  fullRange: boolean;
};

/** Light of SDR white, cd/m²: what 1 is in the working space (ITU-R BT.2408). */
export const REFERENCE_WHITE = 203;

/** H.273's primaries, as xy (red, green, blue, white). */
const PRIMARIES: Record<number, [Xy, Xy, Xy, Xy]> = {
  1: [
    [0.64, 0.33],
    [0.3, 0.6],
    [0.15, 0.06],
    [0.3127, 0.329],
  ],
  4: [
    [0.67, 0.33],
    [0.21, 0.71],
    [0.14, 0.08],
    [0.31, 0.316],
  ],
  5: [
    [0.64, 0.33],
    [0.29, 0.6],
    [0.15, 0.06],
    [0.3127, 0.329],
  ],
  6: [
    [0.63, 0.34],
    [0.31, 0.595],
    [0.155, 0.07],
    [0.3127, 0.329],
  ],
  7: [
    [0.63, 0.34],
    [0.31, 0.595],
    [0.155, 0.07],
    [0.3127, 0.329],
  ],
  8: [
    [0.681, 0.319],
    [0.243, 0.692],
    [0.145, 0.049],
    [0.31, 0.316],
  ],
  9: [
    [0.708, 0.292],
    [0.17, 0.797],
    [0.131, 0.046],
    [0.3127, 0.329],
  ],
  10: [
    [1, 0],
    [0, 1],
    [0, 0],
    [1 / 3, 1 / 3],
  ],
  11: [
    [0.68, 0.32],
    [0.265, 0.69],
    [0.15, 0.06],
    [0.314, 0.351],
  ],
  12: [
    [0.68, 0.32],
    [0.265, 0.69],
    [0.15, 0.06],
    [0.3127, 0.329],
  ],
  22: [
    [0.63, 0.34],
    [0.295, 0.605],
    [0.155, 0.077],
    [0.3127, 0.329],
  ],
};

const NAMES: Record<number, string> = {
  4: 'BT.470 System M',
  5: 'BT.470 System B, G',
  6: 'SMPTE 170M',
  7: 'SMPTE 240M',
  8: 'Generic film',
  9: 'BT.2020',
  10: 'CIE 1931 XYZ',
  11: 'DCI-P3',
  12: 'Display P3',
  22: 'EBU Tech. 3213-E',
};

/** The BT.709 camera curve undone (BT.601, BT.2020 too): as Skia and the browsers read it. */
const BT709_CURVE: Curve = {
  kind: 'para',
  type: 3,
  params: [1 / 0.45, 1 / 1.099, 0.099 / 1.099, 1 / 4.5, 0.081],
};

/** SDR transfers as tone curves (device value → linear light). */
const CURVES: Record<number, Curve> = {
  1: BT709_CURVE,
  4: { kind: 'gamma', gamma: 2.2 },
  5: { kind: 'gamma', gamma: 2.8 },
  6: BT709_CURVE,
  7: {
    kind: 'para',
    type: 3,
    params: [1 / 0.45, 1 / 1.1115, 0.1115 / 1.1115, 1 / 4, 0.0913],
  },
  8: { kind: 'gamma', gamma: 1 },
  13: SRGB_CURVE,
  14: BT709_CURVE,
  15: BT709_CURVE,
};

export const PQ = 16;
export const HLG = 18;

/** Whether H.273's `transfer` is HDR's: PQ or HLG. */
export const isHdrTransfer = (transfer: number) =>
  transfer === PQ || transfer === HLG;

/** The primaries named, else (unspecified, or a code point H.273 reserves) BT.709's: sRGB's. */
const primariesFor = (code: number) => PRIMARIES[code] ?? PRIMARIES[1];

/**
 * The space `cicp` names, with its SDR tone curve (straight for PQ and HLG,
 * whose light `hdrToLinear` makes); null for sRGB itself, the working
 * space's own colors. An unspecified transfer reads as sRGB's, as viewers do.
 */
export function cicpSpace(cicp: Cicp): ProfileSpec | null {
  const hdr = isHdrTransfer(cicp.transfer);
  const curve: Curve = hdr
    ? { kind: 'gamma', gamma: 1 }
    : (CURVES[cicp.transfer] ?? SRGB_CURVE);
  const named = PRIMARIES[cicp.primaries] ? cicp.primaries : 1;
  if (named === 1 && curve === SRGB_CURVE) return null;
  return screen(
    `${NAMES[named] ?? 'BT.709'} (H.273 ${cicp.primaries}/${cicp.transfer})`,
    primariesOf(...primariesFor(cicp.primaries)),
    curve,
  );
}

/** PQ's signal (SMPTE ST 2084) as light, cd/m². */
export function pqLight(signal: number): number {
  const m1 = 2610 / 16384;
  const m2 = (2523 / 4096) * 128;
  const c1 = 3424 / 4096;
  const c2 = (2413 / 4096) * 32;
  const c3 = (2392 / 4096) * 32;
  const p = Math.max(signal, 0) ** (1 / m2);
  return 10000 * (Math.max(p - c1, 0) / (c2 - c3 * p)) ** (1 / m1);
}

const HLG_A = 0.17883277;
const HLG_B = 1 - 4 * HLG_A;
const HLG_C = 0.5 - HLG_A * Math.log(4 * HLG_A);

/** HLG's signal as scene light, 0–1 (BT.2100's inverse OETF). */
export function hlgScene(signal: number): number {
  const v = Math.max(signal, 0);
  return v <= 0.5 ? (v * v) / 3 : (Math.exp((v - HLG_C) / HLG_A) + HLG_B) / 12;
}

/** HLG's display: BT.2100's nominal 1000 cd/m² peak, its system gamma 1.2 there. */
const HLG_PEAK = 1000;
const HLG_GAMMA = 1.2;

/**
 * PQ or HLG samples (RGBA, in place) as linear light in their primaries,
 * SDR white at 1. HLG goes through BT.2100's display (OOTF) at its nominal
 * 1000 cd/m² peak, by the light of the space's own luminance.
 */
export function hdrToLinear(data: Float32Array, cicp: Cicp) {
  if (cicp.transfer === PQ) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = pqLight(data[i]) / REFERENCE_WHITE;
      data[i + 1] = pqLight(data[i + 1]) / REFERENCE_WHITE;
      data[i + 2] = pqLight(data[i + 2]) / REFERENCE_WHITE;
    }
    return;
  }
  // The luminance of each primary: Y of the primaries' XYZ.
  const [wr, wg, wb] = luminanceOf(primariesFor(cicp.primaries));
  const scale = HLG_PEAK / REFERENCE_WHITE;
  for (let i = 0; i < data.length; i += 4) {
    const r = hlgScene(data[i]);
    const g = hlgScene(data[i + 1]);
    const b = hlgScene(data[i + 2]);
    const y = wr * r + wg * g + wb * b;
    const gain = y > 0 ? scale * y ** (HLG_GAMMA - 1) : 0;
    data[i] = r * gain;
    data[i + 1] = g * gain;
    data[i + 2] = b * gain;
  }
}

/** The share of white's luminance each primary gives (they add to 1). */
function luminanceOf(xy: [Xy, Xy, Xy, Xy]): number[] {
  const primaries = primariesOf(...xy);
  return primaries.map((p) => p[1]);
}
