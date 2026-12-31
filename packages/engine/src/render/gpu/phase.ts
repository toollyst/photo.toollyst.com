/*
 * A place along a line worked out in whole numbers on the GPU: n × k + c
 * for a pixel's index n, as its whole part and its fraction. A float's 24
 * bits hold a value like 25,000.37 only to a few thousandths, so a wave's
 * phase or a noise's lattice cell far from 0 (a filter's origin moved out,
 * a high octave) would lose the fraction that places it; in whole numbers
 * the fraction is kept to 2⁻⁴⁸ wherever it is. k and c are given as five
 * 16-bit limbs each (`fixedLimbs`), exact in the f32 table a pass reads.
 * `fixedPhase` is the same arithmetic on the CPU, for tests. Pure.
 */

/** Table entries one fixed value takes. */
export const FIXED_LIMBS = 5;

/**
 * `v` as five 16-bit limbs, exact as f32: its whole part (floor) mod 2³²,
 * high then low, and its fraction to 2⁻⁴⁸, highest first.
 */
export function fixedLimbs(v: number): number[] {
  const whole = Math.floor(v);
  const bits = whole >>> 0;
  const fraction = Math.floor((v - whole) * 2 ** 48);
  const f2 = Math.floor(fraction / 2 ** 32);
  const rest = fraction - f2 * 2 ** 32;
  const f1 = Math.floor(rest / 2 ** 16);
  return [bits >>> 16, bits & 0xffff, f2, f1, rest - f1 * 2 ** 16];
}

/**
 * n × k + c (n a whole number, 0–65536; k ≥ 0) from their limbs, as the
 * shader's `fixed_phase` works it out: the whole part as a 32-bit signed
 * number (wrapping as JavaScript's bit operations do) and the fraction,
 * 0 to below 1.
 */
export function fixedPhase(
  n: number,
  k: readonly number[],
  c: readonly number[],
): { whole: number; fraction: number } {
  const a0 = n * k[4];
  const a1 = n * k[3];
  const a2 = n * k[2];
  const s0 = (a0 % 65536) + c[4];
  const s1 = Math.floor(a0 / 65536) + (a1 % 65536) + c[3] + (s0 >>> 16);
  const s2 = Math.floor(a1 / 65536) + (a2 % 65536) + c[2] + (s1 >>> 16);
  const whole =
    (Math.floor(a2 / 65536) +
      (s2 >>> 16) +
      Math.imul(n, k[1]) +
      (Math.imul(n, k[0]) << 16) +
      ((c[0] << 16) | c[1])) |
    0;
  const fraction =
    ((s2 & 0xffff) + ((s1 & 0xffff) + (s0 & 0xffff) / 65536) / 65536) / 65536;
  return { whole, fraction };
}

/**
 * The shader's side: `fixed_phase(n, at)` reads k's limbs at `table[at]`
 * and c's after them (a pass with `table`), as `fixedPhase`.
 */
export const WGSL_PHASE = /* wgsl */ `
struct Phase {
  whole: i32,
  fraction: f32,
}
fn limb(at: u32) -> u32 { return u32(table[at]); }
fn fixed_phase(n: u32, at: u32) -> Phase {
  let a0 = n * limb(at + 4u);
  let a1 = n * limb(at + 3u);
  let a2 = n * limb(at + 2u);
  let s0 = (a0 & 0xffffu) + limb(at + 9u);
  let s1 = (a0 >> 16u) + (a1 & 0xffffu) + limb(at + 8u) + (s0 >> 16u);
  let s2 = (a1 >> 16u) + (a2 & 0xffffu) + limb(at + 7u) + (s1 >> 16u);
  let whole = (a2 >> 16u) + (s2 >> 16u) + n * limb(at + 1u) +
    ((n * limb(at)) << 16u) + ((limb(at + 5u) << 16u) | limb(at + 6u));
  let fraction = (f32(s2 & 0xffffu) +
    (f32(s1 & 0xffffu) + f32(s0 & 0xffffu) / 65536.0) / 65536.0) / 65536.0;
  return Phase(bitcast<i32>(whole), fraction);
}
`;
