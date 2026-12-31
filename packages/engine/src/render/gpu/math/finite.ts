import { MOST_HALF_BITS } from '../../../core/finite';
import { type PixelPass, runPixelPass } from '../pass';
import { closePicture, type Picture } from '../picture';

/*
 * Worker only. A file's floats as the engine works on them
 * (`core/finite.ts`): NaN 0, ±∞ ±65504, every finite value as it is. By
 * their bits, as WGSL may take a float for never NaN nor ∞.
 */

const FINITE_PASS: PixelPass = {
  name: 'finite',
  values: [],
  code: /* wgsl */ `
fn finite_of(v: f32) -> f32 {
  let b = bitcast<u32>(v);
  if ((b & 0x7f800000u) != 0x7f800000u) { return v; }
  if ((b & 0x007fffffu) != 0u) { return 0.0; }
  return bitcast<f32>((b & 0x80000000u) | ${MOST_HALF_BITS}u);
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(finite_of(color.r), finite_of(color.g), finite_of(color.b), finite_of(color.a));
}
`,
};

/** A file's picture as the engine works on it: a new picture, `picture` closed. */
export function finitePicture(device: GPUDevice, picture: Picture): Picture {
  try {
    return runPixelPass(device, FINITE_PASS, picture, {});
  } finally {
    closePicture(device, picture);
  }
}
