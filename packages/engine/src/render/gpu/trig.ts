/*
 * Worker only. Sine, cosine and arctangent for shaders that place pixels
 * by them (a twirl, a fisheye undone, a panorama turned): WGSL's own may
 * be off by as much as 2⁻¹¹ (a GPU's fast ones are), which a 4,000 px
 * picture turns into a pixel's tenth. These are Cephes' single-precision
 * polynomials on a reduced argument, each a few floats' rounding off on
 * any GPU and on SwiftShader alike. Angles are in turns (a whole circle
 * is 1), so a phase worked out in whole numbers (`phase.ts`) is reduced
 * exactly. The coefficients are here once, for the shader and its test.
 *
 * Every shader's trigonometry is these, never WGSL's built-ins
 * (`test/render/wgsl-trig.test.ts`): colors held to the exact float
 * result are too (a hue turned, a contour, noise). SwiftShader, the
 * WebGPU a device without a usable GPU runs, is 1.9e-4 off in its own
 * sin and cos (Metal 6e-7), past the exact checks' 1/4096 of a level;
 * and WGSL's atan2 may be 4096 ulps off and leaves atan2(0, 0)
 * undefined, where `precise_atan2` gives 0 as Math.atan2 does.
 */

/** sin x ≈ x + x³ (s0 + s1 x² + s2 x⁴), |x| ≤ π/4. */
export const SIN_COEFFICIENTS = [
  -1.6666654611e-1, 8.3321608736e-3, -1.9515295891e-4,
] as const;
/** cos x ≈ 1 − x²/2 + x⁴ (c0 + c1 x² + c2 x⁴), |x| ≤ π/4. */
export const COS_COEFFICIENTS = [
  4.166664568298827e-2, -1.388731625493765e-3, 2.443315711809948e-5,
] as const;
/** atan z ≈ z + z³ (a0 + a1 z² + a2 z⁴ + a3 z⁶), |z| ≤ tan(π/8). */
export const ATAN_COEFFICIENTS = [
  -3.33329491539e-1, 1.99777106478e-1, -1.38776856032e-1, 8.05374449538e-2,
] as const;

const [s0, s1, s2] = SIN_COEFFICIENTS;
const [c0, c1, c2] = COS_COEFFICIENTS;
const [a0, a1, a2, a3] = ATAN_COEFFICIENTS;

export const WGSL_TRIG = /* wgsl */ `
const TAU: f32 = 6.283185307179586;
const QUARTER_PI: f32 = 0.7853981633974483;
const HALF_PI: f32 = 1.5707963267948966;
// The sine and cosine of t turns.
fn sin_cos_turns(t: f32) -> vec2f {
  let f = t - round(t);
  let q = round(f * 4.0);
  let x = (f - q * 0.25) * TAU;
  let z = x * x;
  let s = x + x * z * ((${s2} * z + ${s1}) * z + ${s0});
  let c = 1.0 - 0.5 * z + z * z * ((${c2} * z + ${c1}) * z + ${c0});
  switch ((i32(q) % 4 + 4) % 4) {
    case 1: { return vec2f(c, -s); }
    case 2: { return vec2f(-s, -c); }
    case 3: { return vec2f(-c, s); }
    default: { return vec2f(s, c); }
  }
}
// The arctangent, radians.
fn precise_atan(v: f32) -> f32 {
  let a = abs(v);
  var base = 0.0;
  var z = a;
  if (a > 2.414213562373095) {
    base = HALF_PI;
    z = -1.0 / a;
  } else if (a > 0.41421356237309503) {
    base = QUARTER_PI;
    z = (a - 1.0) / (a + 1.0);
  }
  let zz = z * z;
  let p = (((${a3} * zz + ${a2}) * zz + ${a1}) * zz + ${a0}) * zz * z + z;
  return select(base + p, -(base + p), v < 0.0);
}
// atan2(y, x) in radians, -π to π; the smaller over the larger, so it
// keeps its precision near either axis.
fn precise_atan2(y: f32, x: f32) -> f32 {
  if (x == 0.0 && y == 0.0) { return 0.0; }
  if (abs(y) > abs(x)) {
    let a = HALF_PI - precise_atan(x / y);
    return select(a, a - 2.0 * HALF_PI, y < 0.0);
  }
  let a = precise_atan(y / x);
  if (x > 0.0) { return a; }
  return select(a + 2.0 * HALF_PI, a - 2.0 * HALF_PI, y < 0.0);
}
`;
