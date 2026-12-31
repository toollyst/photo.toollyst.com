import {
  BRADFORD,
  BRADFORD_INVERSE,
  D50,
  diagonal,
  inverse,
  type Mat3,
  multiply,
  transform,
} from '../core/color/color-space';
import {
  type ColorProfile,
  type Curve,
  colorProfile,
  type ProfileSpec,
} from './icc';

/*
 * The RGB spaces every editor offers, made from their published primaries,
 * white and tone curve (nothing copied from anyone's file): sRGB is the
 * canvas's own space, the others are what a photo may come in or go out as.
 */

export type Xy = [number, number];

const xyz = ([x, y]: Xy, Y = 1) => [(x / y) * Y, Y, ((1 - x - y) / y) * Y];

/** The primaries' XYZ, adapted to D50 by Bradford as ICC wants. */
export function primariesOf(
  red: Xy,
  green: Xy,
  blue: Xy,
  white: Xy,
): number[][] {
  const columns = [red, green, blue].map((p) => xyz(p));
  const m = [0, 1, 2].flatMap((row) =>
    columns.map((c) => c[row]),
  ) as unknown as Mat3;
  const w = xyz(white);
  const s = transform(inverse(m), w);
  const scaled = columns.map((c, i) => c.map((v) => v * s[i]));
  const from = transform(BRADFORD, w);
  const to = transform(BRADFORD, D50);
  const adapt = multiply(
    BRADFORD_INVERSE,
    multiply(
      diagonal([to[0] / from[0], to[1] / from[1], to[2] / from[2]]),
      BRADFORD,
    ),
  );
  return scaled.map((c) =>
    transform(adapt, c).map((v) => Math.round(v * 1e5) / 1e5),
  );
}

export const D65_XY: Xy = [0.3127, 0.329];
const D50_XY: Xy = [0.3457, 0.3585];

export const SRGB_CURVE: Curve = {
  kind: 'para',
  type: 3,
  params: [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045],
};

/** A screen's profile: its primaries (D50) and one tone curve for all three. */
export const screen = (
  name: string,
  primaries: number[][],
  curve: Curve,
): ProfileSpec => ({
  name,
  copyright: 'No copyright, use freely',
  deviceClass: 'mntr',
  model: 'rgb',
  pcs: 'XYZ',
  white: [...D50],
  shaper: { primaries, curves: [curve, curve, curve] },
  tables: {},
  intent: 'perceptual',
});

/** Each RGB space's red, green, blue and white, as xy: what a file names its primaries by. */
export const RGB_SPACE_XY = {
  srgb: [[0.64, 0.33], [0.3, 0.6], [0.15, 0.06], D65_XY],
  'display-p3': [[0.68, 0.32], [0.265, 0.69], [0.15, 0.06], D65_XY],
  'adobe-rgb': [[0.64, 0.33], [0.21, 0.71], [0.15, 0.06], D65_XY],
  'prophoto-rgb': [
    [0.7347, 0.2653],
    [0.1596, 0.8404],
    [0.0366, 0.0001],
    D50_XY,
  ],
} satisfies Record<string, [Xy, Xy, Xy, Xy]>;

/** The RGB spaces by id. */
export const RGB_SPACES = {
  srgb: screen(
    'sRGB IEC61966-2.1',
    primariesOf(...RGB_SPACE_XY.srgb),
    SRGB_CURVE,
  ),
  'display-p3': screen(
    'Display P3',
    primariesOf(...RGB_SPACE_XY['display-p3']),
    SRGB_CURVE,
  ),
  'adobe-rgb': screen(
    'Adobe RGB (1998) compatible',
    primariesOf(...RGB_SPACE_XY['adobe-rgb']),
    { kind: 'gamma', gamma: 563 / 256 },
  ),
  'prophoto-rgb': screen(
    'ProPhoto RGB compatible',
    primariesOf(...RGB_SPACE_XY['prophoto-rgb']),
    { kind: 'gamma', gamma: 1.8 },
  ),
} satisfies Record<string, ProfileSpec>;

export type RgbSpaceId = keyof typeof RGB_SPACES;

export const RGB_SPACE_IDS = Object.keys(RGB_SPACES) as RgbSpaceId[];

const made = new Map<string, ColorProfile>();

/** The profile of an RGB space, made once. */
export function rgbProfile(id: RgbSpaceId): ColorProfile {
  let profile = made.get(id);
  if (!profile) {
    profile = colorProfile(RGB_SPACES[id]);
    made.set(id, profile);
  }
  return profile;
}

/** The canvas's own space. */
export const srgbProfile = () => rgbProfile('srgb');
