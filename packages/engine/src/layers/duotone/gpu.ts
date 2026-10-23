import { rgbOfHex } from '../../core/color-space';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { duotone } from './spec';

/*
 * Worker only. Duotone on the GPU (`render.ts`): each pixel's luma, its
 * contrast changed round middle gray, picks a color between the shadows
 * and highlights colors.
 */

const DUOTONE: PixelPass = {
  name: 'duotone',
  values: ['contrast', 'dark0', 'dark1', 'dark2', 'light0', 'light1', 'light2'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let middle = 128.0 / 255.0;
  let t = clamp(values.contrast * (luma_of(color.rgb) - middle) + middle, 0.0, 1.0);
  let dark = vec3f(values.dark0, values.dark1, values.dark2);
  let light = vec3f(values.light0, values.light1, values.light2);
  return vec4f(dark + (light - dark) * t, color.a);
}
`,
};

export const gpuDuotone: GpuRenderer<typeof duotone.props> = (
  input,
  props,
  { device },
) => {
  const c = props.contrast * 2.55;
  const values: Record<string, number> = {
    contrast: (259 * (c + 255)) / (255 * (259 - c)),
  };
  rgbOfHex(props.shadows).forEach((v, i) => {
    values[`dark${i}`] = v / 255;
  });
  rgbOfHex(props.highlights).forEach((v, i) => {
    values[`light${i}`] = v / 255;
  });
  return runPixelPass(device, DUOTONE, input, values);
};
