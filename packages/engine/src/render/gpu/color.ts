import type { Mat3 } from '../../core/color-space';
import type { PixelPass } from './pass';

/*
 * Worker only. WGSL that several pixel passes share (`pass.ts` has the
 * sRGB curve and the tables): HSL both ways, and a 3×3 matrix in the
 * pass's values. A pass puts the block it uses into its `code`.
 */

/**
 * HSL as the 8-bit adjustments work it out (`adjust/color-balance.ts`'s
 * `withLightness`, the Color Mixer's `channel`): `hsl_of` gives hue (0–1),
 * saturation and lightness, `rgb_of_hsl` turns them back; a hue past 0–1
 * goes round the wheel.
 */
export const WGSL_HSL = /* wgsl */ `
fn hsl_of(c: vec3f) -> vec3f {
  let most = max(c.r, max(c.g, c.b));
  let least = min(c.r, min(c.g, c.b));
  let d = most - least;
  let l = (most + least) / 2.0;
  if (d == 0.0) { return vec3f(0.0, 0.0, l); }
  let room = select(most + least, 2.0 - most - least, l > 0.5);
  // Never 0 in 0–1; past it HSL has no saturation to give.
  let s = select(d / room, 0.0, room == 0.0);
  var h: f32;
  if (most == c.r) {
    h = (c.g - c.b) / d + select(0.0, 6.0, c.g < c.b);
  } else if (most == c.g) {
    h = (c.b - c.r) / d + 2.0;
  } else {
    h = (c.r - c.g) / d + 4.0;
  }
  return vec3f(h / 6.0, s, l);
}
fn hsl_channel(p: f32, q: f32, t: f32) -> f32 {
  let u = t - floor(t);
  if (u < 1.0 / 6.0) { return p + (q - p) * 6.0 * u; }
  if (u < 0.5) { return q; }
  if (u < 2.0 / 3.0) { return p + (q - p) * (2.0 / 3.0 - u) * 6.0; }
  return p;
}
fn rgb_of_hsl(hsl: vec3f) -> vec3f {
  let s = hsl.y;
  let l = hsl.z;
  let q = select(l + s - l * s, l * (1.0 + s), l < 0.5);
  let p = 2.0 * l - q;
  return vec3f(
    hsl_channel(p, q, hsl.x + 1.0 / 3.0),
    hsl_channel(p, q, hsl.x),
    hsl_channel(p, q, hsl.x - 1.0 / 3.0),
  );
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
 * lens filters work (`core/white-balance.ts`'s `applyLinearMatrix`).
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
