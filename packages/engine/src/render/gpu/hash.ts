/*
 * Worker only. `filters/hash.ts`'s `hash` in WGSL: a number 0–1 for a
 * place and a use, the same bits as the CPU's (all arithmetic is mod 2³²),
 * so a filter's randomness is the same on both engines. A pass puts it in
 * its `code`.
 */
export const WGSL_HASH = /* wgsl */ `
fn hash(x: u32, y: u32, salt: u32) -> f32 {
  var h = x * 374761393u + y * 668265263u + salt * 1442695u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return f32(h) / 4294967296.0;
}
`;
