import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { posterize } from './spec';

/*
 * Worker only. Posterize on the GPU (`adjust/tones.ts`'s `posterize`):
 * each channel to the nearest of `levels` even steps from black to white.
 * Values past white keep stepping.
 */

const POSTERIZE: PixelPass = {
  name: 'posterize',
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
) => runPixelPass(device, POSTERIZE, picture, { steps: levels - 1 });

export const gpuPosterize: GpuRenderer<typeof posterize.props> = (
  input,
  props,
  { device },
) =>
  posterizedPicture(
    device,
    input,
    Math.max(2, Math.min(255, Math.round(props.levels))),
  );
