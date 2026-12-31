import type { FloatPicture } from '../codecs/float-picture';
import {
  inverse,
  type Mat3,
  multiply,
  transform,
} from '../core/color/color-space';
import { finiteSample } from '../core/finite';
import {
  type Curve,
  colorProfile,
  curveAt,
  type Intent,
  type ProfileSpec,
} from './icc';
import { readIcc } from './icc-file';
import { RGB_SPACES, SRGB_CURVE as SRGB_TONE } from './profiles';
import { colorProgram } from './program';
import { bakeRgb, readBaked } from './transform';

/*
 * The 32-bit engine's working space (docs/high-bit-pipeline.md): extended
 * sRGB, sRGB's primaries and tone curve with values allowed below 0 and
 * above 1, so a wider space's colors (Display P3, Adobe RGB, ProPhoto) and
 * light brighter than white come through unclipped. Pictures come in from
 * their profile and go out to one without clamping: matrix-and-curve RGB
 * and gray profiles exactly, the curves mirrored below 0 and carried on
 * above 1 as extended sRGB does; profiles made of tables through their
 * tables (which hold only their own gamut). Pure: floats in, floats out.
 */

/** A tone curve both ways, for any number: device value ↔ linear light. */
export type ExtendedCurve = {
  decode: (device: number) => number;
  encode: (linear: number) => number;
};

/** The inverse of a curve on 0 and up (parametric curves exactly, tables by search). */
function inverseOf(curve: Curve): (y: number) => number {
  switch (curve.kind) {
    case 'gamma':
      return (y) => y ** (1 / curve.gamma);
    case 'para': {
      const [g, a = 1, b = 0, c = 0, d = 0, e = 0, f = 0] = curve.params;
      const root = (v: number) => (v > 0 ? v ** (1 / g) : 0);
      switch (curve.type) {
        case 0:
          return root;
        case 1:
          return (y) => (root(y) - b) / a;
        case 2:
          return (y) => (root(y - c) - b) / a;
        case 3:
          return (y) => (y < c * d && c ? y / c : (root(y) - b) / a);
        default:
          return (y) =>
            y < c * d + f && c ? (y - f) / c : (root(y - e) - b) / a;
      }
    }
    case 'table': {
      const { values } = curve;
      const n = values.length - 1;
      if (n < 1) return (y) => y;
      return (y) => {
        if (y >= values[n]) {
          const slope = (values[n] - values[n - 1]) * n;
          return slope ? 1 + (y - values[n]) / slope : 1;
        }
        let low = 0;
        let high = n;
        while (high - low > 1) {
          const mid = (low + high) >> 1;
          if (values[mid] <= y) low = mid;
          else high = mid;
        }
        const span = values[high] - values[low];
        return (low + (span ? (y - values[low]) / span : 0)) / n;
      };
    }
  }
}

/**
 * A profile's curve for any number, as extended sRGB carries one: mirrored
 * below 0, and above 1 the formula on (a table along its last step).
 */
export function extendedCurve(curve: Curve): ExtendedCurve {
  let forward = (x: number) => curveAt(curve, x);
  if (curve.kind === 'table' && curve.values.length > 1) {
    const { values } = curve;
    const n = values.length - 1;
    const slope = (values[n] - values[n - 1]) * n;
    forward = (x) => (x > 1 ? values[n] + (x - 1) * slope : curveAt(curve, x));
  }
  const back = inverseOf(curve);
  return {
    decode: (x) => (x < 0 ? -forward(-x) : forward(x)),
    encode: (y) => (y < 0 ? -back(-y) : back(y)),
  };
}

/** A matrix whose columns are the primaries' XYZ. */
const columns = (primaries: number[][]): Mat3 =>
  [0, 1, 2].flatMap((row) => primaries.map((p) => p[row])) as unknown as Mat3;

const SRGB_PRIMARIES = RGB_SPACES.srgb.shaper?.primaries ?? [];
const SRGB = extendedCurve(SRGB_TONE);
/** D50 XYZ → linear sRGB, the inverse of sRGB's own primaries (as the profiles connect). */
const SRGB_OF_PCS = inverse(columns(SRGB_PRIMARIES));

/** How a space's values become linear sRGB: a curve a channel and a matrix, or a gray curve. */
type Shaper = {
  curves: ExtendedCurve[];
  /** Linear values → linear sRGB; none for gray, whose light is the same on all three. */
  matrix: Mat3 | null;
};

function shaperOf(spec: ProfileSpec): Shaper | null {
  const { shaper } = spec;
  if (!shaper) return null;
  if (spec.model === 'gray') {
    const curve = extendedCurve(shaper.curves[0]);
    return { curves: [curve, curve, curve], matrix: null };
  }
  if (spec.model !== 'rgb' || !shaper.primaries) return null;
  return {
    curves: shaper.curves.map(extendedCurve),
    matrix: multiply(SRGB_OF_PCS, columns(shaper.primaries)),
  };
}

/** Linear sRGB brought to a space's own linear light; null for one without primaries (gray, tables). */
export function linearToSpace(spec: ProfileSpec): Mat3 | null {
  const matrix = shaperOf(spec)?.matrix;
  return matrix ? inverse(matrix) : null;
}

/** sRGB's own primaries, within what a profile's fixed-point numbers keep of them. */
function hasSrgbPrimaries(spec: ProfileSpec): boolean {
  const { shaper } = spec;
  if (spec.model !== 'rgb' || !shaper?.primaries) return false;
  return shaper.primaries.every((p, i) =>
    p.every((v, k) => Math.abs(v - SRGB_PRIMARIES[i][k]) < 5e-4),
  );
}

/** sRGB itself: its primaries and curve within a step of 16 bits (as most embedded sRGB profiles are). */
function isSrgb(spec: ProfileSpec): boolean {
  const { shaper } = spec;
  return (
    hasSrgbPrimaries(spec) &&
    !!shaper &&
    shaper.curves.every((curve) => {
      for (let i = 0; i <= 256; i++) {
        const x = i / 256;
        const want = SRGB.decode(x);
        if (Math.abs(curveAt(curve, x) - want) > 2 / 65535) return false;
      }
      return true;
    })
  );
}

/** The space a picture's colors are in: its profile, else the colors it names; null for sRGB or a profile that can't be read. */
function spaceOf(picture: FloatPicture): ProfileSpec | null {
  if (picture.profile) {
    try {
      return readIcc(picture.profile);
    } catch {
      // A broken profile is left out, as viewers do.
      return null;
    }
  }
  return picture.space ?? null;
}

const LINEAR: ExtendedCurve = { decode: (x) => x, encode: (x) => x };

/**
 * `picture` in the working space, extended sRGB, unclamped: colors outside
 * sRGB come out below 0 or above 1. Converts from its profile (else the
 * colors it names, else it is sRGB already), as relative colorimetric
 * unless `intent` says otherwise (only table profiles differ by intent).
 * A profile for other colors than the picture's (CMYK, Lab) is left out.
 * The result has no profile; alpha is kept.
 */
export function toWorkingSpace(
  picture: FloatPicture,
  intent: Intent = 'relative',
): FloatPicture {
  const { width, height, bits } = picture;
  // Already sRGB: the same values (the same array).
  const done = (data: Float32Array): FloatPicture => ({
    width,
    height,
    data,
    bits,
  });
  const spec = spaceOf(picture);
  const fits = spec && (spec.model === 'rgb' || spec.model === 'gray');
  if (!fits || (!picture.linear && isSrgb(spec))) {
    if (!picture.linear) return done(picture.data);
    // Linear light in sRGB's primaries.
    return done(
      convert(picture.data, { curves: [LINEAR, LINEAR, LINEAR], matrix: null }),
    );
  }
  const shaper = shaperOf(spec);
  if (shaper) {
    if (picture.linear) shaper.curves = [LINEAR, LINEAR, LINEAR];
    // sRGB's primaries are sRGB's: no matrix of the profile's rounded
    // numbers (s15Fixed16) between them, which moved an exact level of a
    // linear sRGB file (a 32-bit TIFF's) by more than float rounding.
    if (hasSrgbPrimaries(spec)) shaper.matrix = null;
    return done(convert(picture.data, shaper));
  }
  return done(throughTables(picture.data, spec, intent));
}

/**
 * Runs a shaper into extended sRGB: a file's colors, NaN and ±∞ first
 * made light (`finiteSample`), as a curve takes no NaN.
 */
function convert(data: Float32Array, { curves, matrix }: Shaper) {
  const out = new Float32Array(data.length);
  const [r, g, b] = curves;
  const e = SRGB.encode;
  const rgb = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    rgb[0] = r.decode(finiteSample(data[i]));
    rgb[1] = g.decode(finiteSample(data[i + 1]));
    rgb[2] = b.decode(finiteSample(data[i + 2]));
    const linear = matrix ? transform(matrix, rgb) : rgb;
    out[i] = e(linear[0]);
    out[i + 1] = e(linear[1]);
    out[i + 2] = e(linear[2]);
    out[i + 3] = data[i + 3];
  }
  return out;
}

/**
 * An RGB profile made of tables (one `toWorkingSpace` reads through a 65³
 * grid of results) as the steps the GPU engine takes for each pixel
 * (`colorProgram`): its own curves, matrix and color table read as
 * `colorProfile` reads them, then the PCS into the working space
 * unclipped. Null for a profile `toWorkingSpace` converts exactly
 * already (matrix-and-curve RGB, gray) or one of other colors.
 */
export function workingSpaceProgram(
  spec: ProfileSpec,
  intent: Intent = 'relative',
): Float32Array | null {
  if (spec.model !== 'rgb' || shaperOf(spec)) return null;
  const profile = colorProfile(spec);
  return colorProgram(3, (steps) => {
    steps.toPcs(profile, intent);
    steps.toWorkingSpace();
  });
}

/**
 * The program that brings `picture` into the working space when its
 * profile is an RGB one made of tables (`workingSpaceProgram`), for the
 * GPU to run in place of `toWorkingSpace`'s 65³ grid; null when
 * `toWorkingSpace` converts it exactly already.
 */
export function workingSpaceProgramOf(
  picture: FloatPicture,
  intent: Intent = 'relative',
): Float32Array | null {
  const spec = spaceOf(picture);
  return spec ? workingSpaceProgram(spec, intent) : null;
}

/** A table profile's colors into extended sRGB: its tables baked once over RGB (or gray), then read per pixel. */
function throughTables(
  data: Float32Array,
  spec: ProfileSpec,
  intent: Intent,
): Float32Array {
  const toPcs = colorProfile(spec).toPcs(intent);
  const srgbOf = (device: number[]) =>
    transform(SRGB_OF_PCS, toPcs(device)).map(SRGB.encode);
  const out = new Float32Array(data.length);
  if (spec.model === 'gray') {
    const steps = 4096;
    const table = Float32Array.from({ length: steps + 1 }, (_, i) =>
      SRGB.decode(srgbOf([i / steps])[1]),
    );
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const at = Math.min(
          steps,
          Math.max(0, finiteSample(data[i + c]) * steps),
        );
        const k = Math.min(steps - 1, Math.floor(at));
        const linear = table[k] + (table[k + 1] - table[k]) * (at - k);
        out[i + c] = SRGB.encode(linear);
      }
      out[i + 3] = data[i + 3];
    }
    return out;
  }
  const baked = bakeRgb(srgbOf, 3, 65);
  const rgb = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    readBaked(
      baked,
      finiteSample(data[i]),
      finiteSample(data[i + 1]),
      finiteSample(data[i + 2]),
      rgb,
    );
    out[i] = rgb[0];
    out[i + 1] = rgb[1];
    out[i + 2] = rgb[2];
    out[i + 3] = data[i + 3];
  }
  return out;
}

/**
 * A working-space picture in `spec`'s space, unclamped: what an export in
 * that profile writes before it rounds (matrix-and-curve RGB and gray
 * profiles; gray takes the light of green). With `linear`, the values stay
 * linear light in the space's primaries, as 32-bit files keep them.
 */
export function fromWorkingSpace(
  picture: FloatPicture,
  spec: ProfileSpec,
  { linear = false }: { linear?: boolean } = {},
): FloatPicture {
  const shaper = shaperOf(spec);
  if (!shaper) {
    throw new Error(`${spec.name} can’t take 32-bit colors yet.`);
  }
  const curves = linear ? [LINEAR, LINEAR, LINEAR] : shaper.curves;
  const matrix = shaper.matrix && inverse(shaper.matrix);
  const { data } = picture;
  const out = new Float32Array(data.length);
  const rgb = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    rgb[0] = SRGB.decode(data[i]);
    rgb[1] = SRGB.decode(data[i + 1]);
    rgb[2] = SRGB.decode(data[i + 2]);
    const own = matrix ? transform(matrix, rgb) : [rgb[1], rgb[1], rgb[1]];
    out[i] = curves[0].encode(own[0]);
    out[i + 1] = curves[1].encode(own[1]);
    out[i + 2] = curves[2].encode(own[2]);
    out[i + 3] = data[i + 3];
  }
  const result: FloatPicture = {
    width: picture.width,
    height: picture.height,
    data: out,
    bits: picture.bits,
    space: spec,
  };
  if (linear) result.linear = true;
  return result;
}
