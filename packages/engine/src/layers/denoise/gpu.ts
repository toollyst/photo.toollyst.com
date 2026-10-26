import { GpuTileSink } from '../../render/gpu/model-tiles';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, levelsOf } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { denoiseInto } from './model';
import type { denoise } from './spec';

/*
 * Worker only. Reduce noise on the GPU (`render.ts`): the model sees the
 * picture in 8 bits, its tiles are laid unrounded (`GpuTileSink`), and the
 * clean picture is mixed with the picture by `strength` in floats. What
 * the model saw clipped away (light past white, colors past sRGB) stays:
 * the model's change is put on the picture as it is.
 */

/** The picture moved toward the clean one (`clean`) by `amount`, from what the model saw of it. */
const MIX: PixelPass = {
  name: 'denoise: mix',
  values: ['amount'],
  pictures: ['clean'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let seen = clamp(color.rgb, vec3f(0.0), vec3f(1.0));
  let drawn = textureLoad(clean, here, 0).rgb;
  return vec4f(color.rgb + (drawn - seen) * values.amount, color.a);
}
`,
};

export const gpuDenoise: GpuRenderer<typeof denoise.props> = async (
  input,
  props,
  { device, status, progress, check },
) => {
  const amount = props.strength / 100;
  if (amount <= 0) return input;
  const { width, height } = input;
  const picture = { width, height, data: await levelsOf(device, input) };
  const sink = new GpuTileSink(device, width, height);
  try {
    await denoiseInto(picture, sink, { status, progress, check });
    return runPixelPass(
      device,
      MIX,
      input,
      { amount },
      { pictures: { clean: sink.picture } },
    );
  } finally {
    closePicture(device, sink.picture);
  }
};
