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
   * r·(1 + d1·r + d2·r² + d3·r³ + …) in the photo, as many terms as there are.
   */
  distortion: number[];
  /** Lateral color: the red read from the green's radius ρ times v + c·ρ + b·ρ² + …. */
  red: number[];
  blue: number[];
  /** Vignetting: the light at radius ρ was 1 + k1·ρ² + k2·ρ⁴ + k3·ρ⁶ + … of what it should be. */
  vignetting: number[];
  /** Where the lens's middle was from the picture's, when it wasn't on it: every radius is from there. */
  middle?: [number, number];
  /** A lens that leaned: a point p is read 2(l·p)p + |p|²l farther, l this. */
  lean?: [number, number];
  /**
   * A fisheye, made straight: its focal length f and k1, k2. A point at
   * radius r is read from f·(θ + k1·θ³ + k2·θ⁵), θ the angle whose tangent
   * is r ∕ f, in place of the distortion's terms.
   */
  fisheye?: [number, number, number];
  /** What of it the picture is free of already: the camera did it as it made its JPEG. Left alone. */
  done?: LensDoing[];
  /** What of it is by what the photo's own file tells of the lens, in place of a database's. */
  told?: LensDoing[];
  /** Turned off, and kept: the lens may have been picked by hand. */
  off?: true;
};

/** What a lens does to a picture, and a profile undoes. */
export type LensDoing = 'distortion' | 'fringes' | 'vignetting';
export const LENS_DOINGS: readonly LensDoing[] = [
  'distortion',
  'fringes',
  'vignetting',
];

/** What a profile that is on undoes, without what is done already; null for none, or one turned off. */
export function lensOn(
  profile: LensProfile | null | undefined,
): LensProfile | null {
  if (!profile || profile.off) return null;
  const { done } = profile;
  if (!done?.length) return profile;
  const { lean, fisheye, ...rest } = profile;
  return {
    ...rest,
    ...(done.includes('distortion')
      ? { distortion: [0, 0, 0, 0] }
      : { ...(lean ? { lean } : {}), ...(fisheye ? { fisheye } : {}) }),
    ...(done.includes('fringes') ? { red: [1, 0, 0], blue: [1, 0, 0] } : {}),
    ...(done.includes('vignetting') ? { vignetting: [0, 0, 0] } : {}),
  };
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** The most terms distortion, a color's radius and vignetting have. */
export const LENS_TERMS = { distortion: 6, fringes: 7, vignetting: 5 } as const;

const numbers = (
  value: unknown,
  length: number,
  most = length,
): number[] | null =>
  Array.isArray(value) &&
  value.length >= length &&
  value.length <= most &&
  value.every((n) => finite(n) && Math.abs(n) < 1000)
    ? value.map((n: number) => Math.round(n * 1e7) / 1e7)
    : null;

/** A profile as kept, or null when the value isn't one. */
export function normalizeLensProfile(value: unknown): LensProfile | null {
  if (!value || typeof value !== 'object') return null;
  const object = value as Record<string, unknown>;
  const name = typeof object.name === 'string' ? object.name.slice(0, 200) : '';
  const distortion = numbers(object.distortion, 4, LENS_TERMS.distortion);
  const red = numbers(object.red, 3, LENS_TERMS.fringes);
  const blue = numbers(object.blue, 3, LENS_TERMS.fringes);
  const vignetting = numbers(object.vignetting, 3, LENS_TERMS.vignetting);
  const middle = numbers(object.middle, 2);
  const lean = numbers(object.lean, 2);
  const fisheye = numbers(object.fisheye, 3);
  const doings = (value: unknown) =>
    LENS_DOINGS.filter((each) => Array.isArray(value) && value.includes(each));
  const done = doings(object.done);
  const told = doings(object.told);
  if (!distortion || !red || !blue || !vignetting) return null;
  return {
    name,
    distortion,
    red,
    blue,
    vignetting,
    ...(middle?.some(Boolean) ? { middle: middle as [number, number] } : {}),
    ...(lean?.some(Boolean) ? { lean: lean as [number, number] } : {}),
    ...(fisheye && fisheye[0] > 0
      ? { fisheye: fisheye as [number, number, number] }
      : {}),
    ...(done.length ? { done } : {}),
    ...(told.length ? { told } : {}),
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
  if (profile.fisheye) {
    const [f, k1, k2] = profile.fisheye;
    const angle = Math.atan(r / f);
    const t2 = angle * angle;
    const read = f * angle * (1 + t2 * (k1 + t2 * k2));
    return 1 + amount * ((r > 1e-6 ? read / r : 1) - 1);
  }
  return 1 + amount * r * along(profile.distortion, r);
}

/** c0 + c1·r + c2·r² + …. */
function along(terms: readonly number[], r: number): number {
  let sum = 0;
  for (let i = terms.length - 1; i >= 0; i--) sum = sum * r + terms[i];
  return sum;
}

/** A corrected picture's point (half diagonals from its middle) as the photo has it: the lens's distortion, by `amount`. */
export function profilePlace(
  profile: LensProfile,
  x: number,
  y: number,
  amount = 1,
): [number, number] {
  const [mx, my] = profile.middle ?? [0, 0];
  const [px, py] = [x - mx, y - my];
  const s = profileStretch(profile, Math.hypot(px, py), amount);
  const [lx, ly] = profile.lean ?? [0, 0];
  const on = 2 * (lx * px + ly * py);
  const r2 = px * px + py * py;
  return [
    mx + px * s + amount * (on * px + r2 * lx),
    my + py * s + amount * (on * py + r2 * ly),
  ];
}

/** The red's and the blue's radius against the green's, at `r`. */
export const profileFringes = (
  profile: LensProfile,
  r: number,
): { red: number; blue: number } => ({
  red: along(profile.red, r),
  blue: along(profile.blue, r),
});

/**
 * What the light at radius `r` (where the lens put it) is multiplied by to
 * undo the lens's vignetting by `amount`: 1 / (1 + amount · its falloff).
 */
export function profileLift(
  profile: LensProfile,
  r: number,
  amount = 1,
): number {
  const r2 = r * r;
  const falloff = r2 * along(profile.vignetting, r2);
  return 1 / Math.max(0.05, 1 + amount * falloff);
}
