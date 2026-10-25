/*
 * The 8-bit level a Uint8ClampedArray stores for a float's `v × 255`
 * (clipped to 0–255, the nearest level, ties to even; NaN 0), worked out
 * from the float's bits in u32 arithmetic: `v × 255` is the mantissa
 * times 255 (under 2³², exact) over a power of two, so the GPU makes the
 * very byte the CPU does, no float rounding or fused multiply-add
 * between. `nearestLevelOfBits` is the same in TypeScript, for tests.
 */

/** WGSL: `nearest_level(v: f32) -> u32`. */
export const WGSL_NEAREST_LEVEL = /* wgsl */ `
fn nearest_level(v: f32) -> u32 {
  let bits = bitcast<u32>(v);
  // 0 and below (the sign bit set), and NaN: 0. From 1.0 on: 255.
  if (bits == 0u || bits > 0x7f800000u) { return 0u; }
  if (bits >= 0x3f800000u) { return 255u; }
  let product = ((bits & 0x7fffffu) | 0x800000u) * 255u;
  let shift = 150u - (bits >> 23u);
  // Under half a level.
  if (shift > 32u) { return 0u; }
  if (shift == 32u) { return select(0u, 1u, product > 0x80000000u); }
  let whole = product >> shift;
  let rest = product & ((1u << shift) - 1u);
  let half = 1u << (shift - 1u);
  return whole + select(0u, 1u, rest > half || (rest == half && (whole & 1u) == 1u));
}
`;

/** `nearest_level` of a 32-bit float given by its bits. */
export function nearestLevelOfBits(bits: number): number {
  if (bits === 0 || bits > 0x7f800000) return 0;
  if (bits >= 0x3f800000) return 255;
  // Under 2³², so a JS number holds it exactly (bit operators would not).
  const product = ((bits & 0x7fffff) | 0x800000) * 255;
  const shift = 150 - (bits >>> 23);
  if (shift > 32) return 0;
  if (shift === 32) return product > 0x80000000 ? 1 : 0;
  const whole = Math.floor(product / 2 ** shift);
  const rest = product - whole * 2 ** shift;
  const half = 2 ** (shift - 1);
  return whole + (rest > half || (rest === half && whole % 2 === 1) ? 1 : 0);
}
