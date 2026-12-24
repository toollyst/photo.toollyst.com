import { describe, expect, it } from 'vitest';
import { valueAtPlace } from '../../src/core/select';

/** A float's bits, so −0 and 0 differ. */
const bitsOf = (value: number) =>
  Number.isNaN(value)
    ? 'NaN'
    : new Int32Array(Float32Array.of(value).buffer)[0];

function agrees(values: Float32Array) {
  const sorted = Float32Array.from(values).sort();
  const before = Float32Array.from(values);
  const places = new Set([0, values.length - 1]);
  for (let k = 0; k <= 16; k++) {
    places.add(Math.floor(((values.length - 1) * k) / 16));
  }
  for (const place of places) {
    expect(bitsOf(valueAtPlace(values, place)), `${place}`).toBe(
      bitsOf(sorted[place]),
    );
  }
  expect([...values].map(bitsOf)).toEqual([...before].map(bitsOf));
}

/** Numbers 0–1, the same every run. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 2 ** 32;
  };
}

describe('the value at a place in order', () => {
  it('is what sorting gives, to the bit', () => {
    const next = random(3);
    agrees(Float32Array.from({ length: 5000 }, () => next() * 255));
    agrees(Float32Array.from({ length: 5000 }, () => (next() - 0.5) * 1e-3));
    // Close together: they share their high halves.
    agrees(Float32Array.from({ length: 5000 }, () => 1 + next() * 1e-4));
    agrees(Float32Array.of(7));
  });

  it('is where many are the same', () => {
    const next = random(5);
    agrees(new Float32Array(1000).fill(3.25));
    agrees(new Float32Array(1000));
    agrees(Float32Array.from({ length: 4000 }, () => Math.floor(next() * 3)));
  });

  it('puts infinities, NaN and the zeros where sorting does', () => {
    const next = random(9);
    const odd = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -0,
      0,
      1e-45,
      -1e-45,
      3.4e38,
    ];
    agrees(
      Float32Array.from({ length: 1000 }, (_, i) =>
        i % 3 ? next() - 0.5 : odd[(i / 3) % odd.length],
      ),
    );
    // NaN whatever its sign and payload.
    const signed = Float32Array.of(1, 2, 0, 0, 5);
    new Uint32Array(signed.buffer).set([0xffc00001, 0x7fc12345], 2);
    agrees(signed);
  });
});
