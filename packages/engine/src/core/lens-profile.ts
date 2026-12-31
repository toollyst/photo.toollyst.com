/*
 * A lens profile (Lightroom's and Camera Raw's Enable Profile Corrections):
 * what a measured lens did at one focal length and aperture, as numbers on
 * the picture. Every radius is in the picture's half diagonals from its
 * middle, so the same profile fits a preview and the full size. Made from
 * lensfun's database (`lens-database.ts`) for the camera that took it.
 * Pure.
 */

/** A lens measured, at the focal length and aperture the photo was taken. */
export type LensProfile = {
  /** The lens, as the database names it (maker and model). */
  name: string;
  /**
   * Distortion: a pixel at radius r in the corrected picture is read from
   * r·(1 + d1·r + d2·r² + d3·r³ + d4·r⁴) in the photo.
   */
  distortion: [number, number, number, number];
  /** Lateral color: the red read from the green's radius ρ times v + c·ρ + b·ρ². */
  red: [number, number, number];
  blue: [number, number, number];
  /** Vignetting: the light at radius ρ was 1 + k1·ρ² + k2·ρ⁴ + k3·ρ⁶ of what it should be. */
  vignetting: [number, number, number];
  /** Turned off, and kept: the lens may have been picked by hand. */
  off?: true;
};

/** A profile that is on; null for none, or one turned off. */
export const lensOn = (profile: LensProfile | null | undefined) =>
  profile && !profile.off ? profile : null;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const numbers = (value: unknown, length: number): number[] | null =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((n) => finite(n) && Math.abs(n) < 1000)
    ? value.map((n: number) => Math.round(n * 1e7) / 1e7)
    : null;

/** A profile as kept, or null when the value isn't one. */
export function normalizeLensProfile(value: unknown): LensProfile | null {
  if (!value || typeof value !== 'object') return null;
  const object = value as Record<string, unknown>;
  const name = typeof object.name === 'string' ? object.name.slice(0, 200) : '';
  const distortion = numbers(object.distortion, 4);
  const red = numbers(object.red, 3);
  const blue = numbers(object.blue, 3);
  const vignetting = numbers(object.vignetting, 3);
  if (!distortion || !red || !blue || !vignetting) return null;
  return {
    name,
    distortion: distortion as LensProfile['distortion'],
    red: red as LensProfile['red'],
    blue: blue as LensProfile['blue'],
    vignetting: vignetting as LensProfile['vignetting'],
    ...(object.off === true ? { off: true } : {}),
  };
}

/**
 * How much farther out (or in) the photo is read than radius `r`:
 * distortion undone by `amount` (1 is the profile's, 2 twice it).
 */
export function profileStretch(
  profile: LensProfile,
  r: number,
  amount = 1,
): number {
  const [d1, d2, d3, d4] = profile.distortion;
  return 1 + amount * r * (d1 + r * (d2 + r * (d3 + r * d4)));
}

/** The red's and the blue's radius against the green's, at `r`. */
export function profileFringes(
  profile: LensProfile,
  r: number,
): { red: number; blue: number } {
  const [vr, cr, br] = profile.red;
  const [vb, cb, bb] = profile.blue;
  return { red: vr + r * (cr + r * br), blue: vb + r * (cb + r * bb) };
}

/**
 * What the light at radius `r` (where the lens put it) is multiplied by to
 * undo the lens's vignetting by `amount`: 1 / (1 + amount · its falloff).
 */
export function profileLift(
  profile: LensProfile,
  r: number,
  amount = 1,
): number {
  const [k1, k2, k3] = profile.vignetting;
  const r2 = r * r;
  const falloff = r2 * (k1 + r2 * (k2 + r2 * k3));
  return 1 / Math.max(0.05, 1 + amount * falloff);
}
