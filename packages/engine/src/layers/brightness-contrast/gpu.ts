import {
  brightnessCurve,
  isNeutralBrightness,
  legacyLine,
} from '../../adjust/brightness-contrast';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { CURVE_SAMPLES, sampleCurve } from '../../render/gpu/tables';
import type { brightnessContrast } from './spec';

/*
 * Worker only. Brightness/Contrast on the GPU
 * (`adjust/brightness-contrast.ts`): the curve sampled finely, and as they
 * are past its ends; the legacy way's line worked out as it is, nothing
 * clipped.
 */

const CURVED: PixelPass = {
  name: 'brightness and contrast',
  values: [],
  table: true,
  code: /* wgsl */ `
fn bent(v: f32) -> f32 {
  return select(curve_at(v, 0u, ${CURVE_SAMPLES}u), v, v <= 0.0 || v >= 1.0);
}
fn pixel(color: vec4f) -> vec4f {
  return vec4f(bent(color.r), bent(color.g), bent(color.b), color.a);
}
`,
};

const STRAIGHT: PixelPass = {
  name: 'legacy brightness and contrast',
  values: ['gain', 'add'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(color.rgb * values.gain + values.add, color.a);
}
`,
};

export const gpuBrightnessContrast: GpuRenderer<
  typeof brightnessContrast.props
> = (input, props, { device }) => {
  if (isNeutralBrightness(props)) return input;
  return props.legacy
    ? runPixelPass(device, STRAIGHT, input, legacyLine(props))
    : runPixelPass(
        device,
        CURVED,
        input,
        {},
        sampleCurve(brightnessCurve(props)),
      );
};
