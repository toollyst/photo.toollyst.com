/*
 * Worker only. `filters/hash.ts`'s `hash` in WGSL: a number 0–1 for a
 * place and a use, the same bits as the CPU's (all arithmetic is mod 2³²),
 * so a filter's randomness is the same on both engines. A pass puts it in
 * its `code`. `hash_bits` is the same number as its 32 bits (the number is
 * them over 2³²): a float holds only 24 of them, so a pass that rounds a
 * scaled hash works on the bits to round as the CPU does.
 */
export const WGSL_HASH = /* wgsl */ `
fn hash_bits(x: u32, y: u32, salt: u32) -> u32 {
  var h = x * 374761393u + y * 668265263u + salt * 1442695u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return h ^ (h >> 16u);
}
fn hash(x: u32, y: u32, salt: u32) -> f32 {
  return f32(hash_bits(x, y, salt)) / 4294967296.0;
}
`;
