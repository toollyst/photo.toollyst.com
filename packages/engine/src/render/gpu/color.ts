import { type Mat3, rgbOfHex } from '../../core/color/color-space';
import type { PixelPass } from './pass';

/*
 * Worker only. WGSL that several pixel passes share (`pass.ts` has the
 * sRGB curve and the tables): HSL both ways, and a 3×3 matrix in the
 * pass's values. A pass puts the block it uses into its `code`.
 */

/** A color setting as RGBA, 0–1: `#rrggbb`, `#rrggbbaa` or `transparent`. */
export function rgbaOf(color: string): [number, number, number, number] {
  if (color === 'transparent') return [0, 0, 0, 0];
  const [r, g, b] = rgbOfHex(color).map((v) => v / 255);
  const alpha =
    color.length === 9
      ? (Number.parseInt(color.slice(7, 9), 16) || 0) / 255
      : 1;
  return [r, g, b, alpha];
}

/**
 * HSL as the 8-bit adjustments work it out (`adjust/color-balance.ts`'s
 * `withLightness`, the Color Mixer's `channel`), held with its chroma
 * (most − least) in place of its saturation so every color goes and comes
 * back, past black and white too (`layers/hue/color.ts` mirrors it,
 * RT-136): `hcl_of` gives hue (0–1), chroma and lightness, `rgb_of_hcl`
 * turns them back (a hue past 0–1 goes round the wheel), `room_at` is
 * HSL's room for chroma at a lightness (saturation × room is the chroma),
 * and `chroma_at` the chroma when the lightness moves with the saturation
 * kept (`chromaAt`).
 */
export const WGSL_HSL = /* wgsl */ `
fn hcl_of(c: vec3f) -> vec3f {
  let most = max(c.r, max(c.g, c.b));
  let least = min(c.r, min(c.g, c.b));
  let d = most - least;
  let l = (most + least) / 2.0;
  if (d == 0.0) { return vec3f(0.0, 0.0, l); }
  var h: f32;
  if (most == c.r) {
    h = (c.g - c.b) / d + select(0.0, 6.0, c.g < c.b);
  } else if (most == c.g) {
    h = (c.b - c.r) / d + 2.0;
  } else {
    h = (c.r - c.g) / d + 4.0;
  }
  return vec3f(h / 6.0, d, l);
}
fn hsl_channel(p: f32, q: f32, t: f32) -> f32 {
  let u = t - floor(t);
  if (u < 1.0 / 6.0) { return p + (q - p) * 6.0 * u; }
  if (u < 0.5) { return q; }
  if (u < 2.0 / 3.0) { return p + (q - p) * (2.0 / 3.0 - u) * 6.0; }
  return p;
}
fn rgb_of_hcl(hcl: vec3f) -> vec3f {
  let q = hcl.z + hcl.y / 2.0;
  let p = hcl.z - hcl.y / 2.0;
  return vec3f(
    hsl_channel(p, q, hcl.x + 1.0 / 3.0),
    hsl_channel(p, q, hcl.x),
    hsl_channel(p, q, hcl.x - 1.0 / 3.0),
  );
}
fn room_at(l: f32) -> f32 {
  return max(0.0, 1.0 - abs(2.0 * l - 1.0));
}
// The room's part of the chroma goes with the room; the rest, past it, is
// scaled by \`rest\`. The saturation's room is mirrored past black and white.
fn chroma_at(d: f32, l: f32, to: f32, rest: f32) -> f32 {
  let room = 1.0 - abs(2.0 * l - 1.0);
  let reach = abs(room);
  let saturation = select(select(0.0, 1.0, d > 0.0), min(d / reach, 1.0), reach > 0.0);
  let held = max(0.0, room) * saturation;
  return room_at(to) * saturation + (d - held) * rest;
}
`;

/**
 * Oklab both ways, on linear sRGB (`core/color/color-space.ts`'s `oklabOf` and
 * `linearOfOklab`); the cube root is odd, so colors outside sRGB go and
 * come back.
 */
export const WGSL_OKLAB = /* wgsl */ `
fn cube_root(x: f32) -> f32 {
  // pow(0, y) is undefined in WGSL.
  return select(sign(x) * pow(abs(x), 1.0 / 3.0), 0.0, x == 0.0);
}
fn oklab_of(c: vec3f) -> vec3f {
  let l = cube_root(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b);
  let m = cube_root(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b);
  let s = cube_root(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b);
  return vec3f(
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  );
}
fn linear_of_oklab(lab: vec3f) -> vec3f {
  let l = pow3(lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z);
  let m = pow3(lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z);
  let s = pow3(lab.x - 0.0894841775 * lab.y - 1.291485548 * lab.z);
  return vec3f(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  );
}
fn pow3(x: f32) -> f32 {
  return x * x * x;
}
`;

/** The values a pass with `WGSL_MATRIX` declares: a 3×3 matrix, row by row. */
export const MATRIX_VALUES = [
  'm0',
  'm1',
  'm2',
  'm3',
  'm4',
  'm5',
  'm6',
  'm7',
  'm8',
] as const;

/** A matrix as the pass's `MATRIX_VALUES`. */
export const matrixValues = (m: Mat3): Record<string, number> =>
  Object.fromEntries(MATRIX_VALUES.map((name, i) => [name, m[i]]));

/** `times_matrix(c)`: the pass's matrix (`MATRIX_VALUES`) times a color. */
export const WGSL_MATRIX = /* wgsl */ `
fn times_matrix(c: vec3f) -> vec3f {
  return vec3f(
    values.m0 * c.r + values.m1 * c.g + values.m2 * c.b,
    values.m3 * c.r + values.m4 * c.g + values.m5 * c.b,
    values.m6 * c.r + values.m7 * c.g + values.m8 * c.b,
  );
}
`;

/**
 * A 3×3 matrix on the light itself (linear sRGB), as white balance and
 * lens filters work (`core/color/white-balance.ts`'s `applyLinearMatrix`).
 */
export const LINEAR_MATRIX: PixelPass = {
  name: 'linear matrix',
  values: MATRIX_VALUES,
  code: /* wgsl */ `
${WGSL_MATRIX}
fn pixel(color: vec4f) -> vec4f {
  let light = times_matrix(vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b)));
  return vec4f(encoded_of(light.r), encoded_of(light.g), encoded_of(light.b), color.a);
}
`,
};
