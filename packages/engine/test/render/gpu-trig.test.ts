import { describe, expect, it } from 'vitest';

import {
  ATAN_COEFFICIENTS,
  COS_COEFFICIENTS,
  SIN_COEFFICIENTS,
} from '../../src/render/gpu/math/trig';

/*
 * The shaders' sine, cosine and arctangent (`render/gpu/math/trig.ts`) worked
 * out here as a GPU does, each step rounded to a float: a few floats'
 * rounding from the exact values, as the pixels they place need.
 */

const f = Math.fround;
const [s0, s1, s2] = SIN_COEFFICIENTS.map(f);
const [c0, c1, c2] = COS_COEFFICIENTS.map(f);
const [a0, a1, a2, a3] = ATAN_COEFFICIENTS.map(f);
const TAU = f(2 * Math.PI);
const HALF_PI = f(Math.PI / 2);
const QUARTER_PI = f(Math.PI / 4);
/** WGSL's round: halves to even. */
const round = (v: number) => {
  const r = Math.round(v);
  return r - v === 0.5 && r % 2 !== 0 ? r - 1 : r;
};

function sinCosTurns(t: number): [number, number] {
  const ff = f(t - round(t));
  const q = round(f(ff * 4));
  const x = f(f(ff - f(q * 0.25)) * TAU);
  const z = f(x * x);
  const s = f(x + f(f(x * z) * f(f(f(f(s2 * z) + s1) * z) + s0)));
  const c = f(
    f(1 - f(0.5 * z)) + f(f(z * z) * f(f(f(f(c2 * z) + c1) * z) + c0)),
  );
  switch ((((q % 4) + 4) % 4) as 0 | 1 | 2 | 3) {
    case 1:
      return [c, -s];
    case 2:
      return [-s, -c];
    case 3:
      return [-c, s];
    default:
      return [s, c];
  }
}

function atan(v: number) {
  const a = Math.abs(v);
  let base = 0;
  let z = a;
  if (a > 2.414213562373095) {
    base = HALF_PI;
    z = f(-1 / a);
  } else if (a > 0.41421356237309503) {
    base = QUARTER_PI;
    z = f(f(a - 1) / f(a + 1));
  }
  const zz = f(z * z);
  const p = f(
    f(f(f(f(f(f(f(f(a3 * zz) + a2) * zz) + a1) * zz) + a0) * zz) * z) + z,
  );
  return v < 0 ? -f(base + p) : f(base + p);
}

describe('the shaders’ trigonometry', () => {
  it('gives sine and cosine within a few floats, over many turns', () => {
    let worst = 0;
    for (let i = 0; i <= 200000; i++) {
      const t = f(-3 + (i / 200000) * 47);
      const [s, c] = sinCosTurns(t);
      worst = Math.max(
        worst,
        Math.abs(s - Math.sin(2 * Math.PI * t)),
        Math.abs(c - Math.cos(2 * Math.PI * t)),
      );
    }
    expect(worst).toBeLessThan(3e-7);
  });

  it('gives the arctangent within a few floats of its size', () => {
    let worst = 0;
    for (let i = -100000; i <= 100000; i++) {
      const v = f(Math.sinh(i / 8000));
      worst = Math.max(
        worst,
        Math.abs(atan(v) - Math.atan(v)) /
          Math.max(1e-30, Math.abs(Math.atan(v))),
      );
    }
    expect(worst).toBeLessThan(4e-7);
  });
});
