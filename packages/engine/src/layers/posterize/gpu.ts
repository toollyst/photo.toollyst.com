import { posterLevels } from '../../adjust/tones';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { posterize } from './spec';

/*
 * Worker only. Posterize on the GPU (`adjust/tones.ts`'s `posterize`):
 * each channel's 256 tones in `levels` equal parts, drawn as even steps
 * from black to white. Values past white keep stepping.
 */

const POSTERIZE: PixelPass = {
  name: 'posterize',
  values: ['levels'],
  code: /* wgsl */ `
fn stepped(v: f32) -> f32 {
  // A level's tone to the bit, so an 8-bit one is never a step short.
  return floor(v * 255.0 * values.levels / 256.0 + 1e-4) / (values.levels - 1.0);
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(stepped(color.r), stepped(color.g), stepped(color.b), color.a);
}
`,
};

/** To the nearest step, as the Filter Gallery's painters take few colors. */
const NEAREST: PixelPass = {
  name: 'nearest of few levels',
  values: ['steps'],
  code: /* wgsl */ `
fn stepped(v: f32) -> f32 {
  // Math.round: halves go up.
  return floor(v * values.steps + 0.5) / values.steps;
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(stepped(color.r), stepped(color.g), stepped(color.b), color.a);
}
`,
};

/** `picture`'s colors each to the nearest of `levels` (2 or more) even steps; a new picture. */
export const posterizedPicture = (
  device: GPUDevice,
  picture: Picture,
  levels: number,
) => runPixelPass(device, NEAREST, picture, { steps: levels - 1 });

export const gpuPosterize: GpuRenderer<typeof posterize.props> = (
  input,
  props,
  { device },
) =>
  runPixelPass(device, POSTERIZE, input, {
    levels: posterLevels(props.levels),
  });
