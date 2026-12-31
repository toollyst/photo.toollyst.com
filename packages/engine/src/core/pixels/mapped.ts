/**
 * `out` filled with `value` of each number of `from`: what a typed array's
 * `from` does with a function, thirty times as fast (it goes by an
 * iterator), which on a picture's pixels is seconds.
 */
export function mapped<
  T extends Uint8Array | Uint8ClampedArray | Float32Array | Float64Array,
>(out: T, from: ArrayLike<number>, value: (n: number) => number): T {
  for (let i = 0; i < out.length; i++) out[i] = value(from[i]);
  return out;
}
