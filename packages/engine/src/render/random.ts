/** A small seeded random generator (mulberry32): the same seed gives the same numbers, so effects never flicker between renders. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The `index`th number (0 first) of `seededRandom(seed)`, without those before it. */
export function randomAt(seed: number, index: number): number {
  const state = ((seed >>> 0) + Math.imul(index + 1, 0x6d2b79f5)) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
