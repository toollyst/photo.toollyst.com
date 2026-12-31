import type { Move, SmearStep } from '../../../filters/blurs';
import { type PixelPass, runPixelPass } from '../pass';
import { closePicture, type Picture } from '../picture';

/*
 * Worker only. A smear on the GPU (`filters/blurs.ts`'s motion, spin and
 * zoom): each step the mean of two copies of the picture, each read
 * between its pixels where the step's move takes the pixel, the reach
 * doubling step by step. On whatever the picture holds; blurs give it
 * premultiplied color.
 */

const MOVES = ['a0', 'a1', 'a2', 'a3', 'tx', 'ty'];

const SMEAR: PixelPass = {
  name: 'smear',
  values: ['cx', 'cy', ...MOVES, ...MOVES.map((name) => `m${name}`)],
  code: /* wgsl */ `
fn read(a: vec4f, t: vec2f) -> vec4f {
  let d = vec2f(here) - vec2f(values.cx, values.cy);
  let p = vec2f(values.cx, values.cy) + vec2f(a.x * d.x + a.y * d.y, a.z * d.x + a.w * d.y) + t;
  return sample_at(input, p);
}
fn pixel(color: vec4f) -> vec4f {
  let plus = read(vec4f(values.a0, values.a1, values.a2, values.a3), vec2f(values.tx, values.ty));
  let minus = read(vec4f(values.ma0, values.ma1, values.ma2, values.ma3), vec2f(values.mtx, values.mty));
  return (plus + minus) / 2.0;
}
`,
};

const valuesOf = ({ a, t }: Move, prefix = '') =>
  Object.fromEntries(
    MOVES.map((name, i) => [`${prefix}${name}`, i < 4 ? a[i] : t[i - 4]]),
  );

/**
 * `picture` through the smear's steps, as a new picture; no steps, the
 * picture itself. `picture` is left to the caller.
 */
export function smearPicture(
  device: GPUDevice,
  picture: Picture,
  steps: readonly SmearStep[],
): Picture {
  let out = picture;
  for (const step of steps) {
    const next = runPixelPass(device, SMEAR, out, {
      cx: step.cx,
      cy: step.cy,
      ...valuesOf(step.plus),
      ...valuesOf(step.minus, 'm'),
    });
    if (out !== picture) closePicture(device, out);
    out = next;
  }
  return out;
}
