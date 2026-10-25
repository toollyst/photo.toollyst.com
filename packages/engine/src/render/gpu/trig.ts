/*
 * Worker only. Sine, cosine and atan2 in WGSL to f32's precision, for the
 * passes whose results are held to the exact float result. WGSL's own
 * allow far more: sin and cos 2^-11 off (SwiftShader, the software
 * WebGPU a device without a usable GPU runs, is 1.9e-4 off; Metal 6e-7)
 * and atan2 4096 ulps. A pass puts the block into its `code` and calls
 * these, never the built-ins (`test/render/wgsl-trig.test.ts`).
 */

/**
 * `sin_cos(x)`: (sin x, cos x), within about 2e-7 for any x the passes
 * give. `atan_2(y, x)`: as Math.atan2, 0 for (0, 0) (WGSL leaves it
 * undefined), within about 3e-7.
 */
export const WGSL_TRIG = /* wgsl */ `
fn sin_cos(x: f32) -> vec2f {
  // x less a whole number of quarter turns, the quarter in three parts
  // (Cody and Waite) so the products are exact, then the polynomials on
  // what is left, within an eighth of a turn either way (Cephes).
  let k = round(x * 0.636619772367581343);
  let r = ((x - k * 1.5703125) - k * 4.837512969970703125e-4) - k * 7.54978995489188216e-8;
  let z = r * r;
  let s = r + r * z * (-1.6666654611e-1 + z * (8.3321608736e-3 + z * -1.9515295891e-4));
  let c = 1.0 - 0.5 * z + z * z * (4.166664568298827e-2 + z * (-1.388731625493765e-3 + z * 2.443315711809948e-5));
  switch (i32(k) & 3) {
    case 0: { return vec2f(s, c); }
    case 1: { return vec2f(c, -s); }
    case 2: { return vec2f(-s, -c); }
    default: { return vec2f(-c, s); }
  }
}
fn atan_2(y: f32, x: f32) -> f32 {
  let ax = abs(x);
  let ay = abs(y);
  let most = max(ax, ay);
  if (most == 0.0) { return 0.0; }
  // The angle of the smaller over the larger, 0–1, from atan near 0.
  var t = min(ax, ay) / most;
  var base = 0.0;
  if (t > 0.414213562373095049) {
    t = (t - 1.0) / (t + 1.0);
    base = 0.785398163397448310;
  }
  let z = t * t;
  var a = base + ((((8.05374449538e-2 * z - 1.38776856032e-1) * z + 1.99777106478e-1) * z - 3.33329491539e-1) * z * t + t);
  if (ay > ax) { a = 1.57079632679489662 - a; }
  if (x < 0.0) { a = 3.14159265358979324 - a; }
  return select(a, -a, y < 0.0);
}
`;
