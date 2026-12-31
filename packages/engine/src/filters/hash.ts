/**
 * `hash`'s 32 bits, unsigned (WGSL's `hash_bits`, `render/gpu/math/hash.ts`):
 * for a use that must round the number as the GPU does.
 */
export function hashBits(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + salt * 1442695;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * A number 0–1 for a place and a use (`salt`), the same every time: the
 * randomness of filters that must draw the same at every size and render.
 */
export function hash(x: number, y: number, salt: number): number {
  return hashBits(x, y, salt) / 4294967296;
}
