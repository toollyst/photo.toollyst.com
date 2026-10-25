import { onDeviceLost } from '../../render/gpu/device';
import { GpuTileSink, PAST_RANGE } from '../../render/gpu/model-tiles';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, levelsOf, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import type { RenderContext } from '../define';
import { pixelsKey, upscaledSize, upscaler } from './model';
import { type upscale, upscaleFactor } from './spec';

/*
 * Worker only. Upscale on the GPU (`render.ts`): the model sees the
 * picture in 8 bits and its tiles are laid unrounded (`GpuTileSink`);
 * the picture's transparency is enlarged from its own alpha in floats, as
 * the 8-bit engine enlarges it from its bytes, and what the model saw
 * clipped away (light past white, colors past sRGB) goes back on,
 * enlarged as Photoshop's bicubic enlarges. A quick preview is the
 * picture enlarged that way, without the model (the 8-bit engine leaves
 * it to the canvas's own smoothing).
 */

/** The model's colors with the picture's alpha (bilinear, edges held, as `withAlpha`) and its range put back. */
const FINISH: PixelPass = {
  name: 'upscale: finish',
  values: ['factor'],
  pictures: ['source', 'past'],
  code: /* wgsl */ `
fn alpha_at(p: vec2i) -> f32 {
  let last = vec2i(textureDimensions(source)) - 1;
  return textureLoad(source, vec2u(clamp(p, vec2i(0), last)), 0).a;
}
fn pixel(color: vec4f) -> vec4f {
  let f = (vec2f(here) + 0.5) / values.factor - 0.5;
  let i = floor(f);
  let k = f - i;
  let a = vec2i(i);
  let a00 = alpha_at(a);
  let a10 = alpha_at(a + vec2i(1, 0));
  let a01 = alpha_at(a + vec2i(0, 1));
  let a11 = alpha_at(a + vec2i(1, 1));
  let top = a00 + (a10 - a00) * k.x;
  let bottom = a01 + (a11 - a01) * k.x;
  let rgb = color.rgb + textureLoad(past, here, 0).rgb;
  return vec4f(rgb, top + (bottom - top) * k.y);
}
`,
};

/**
 * The model's last drawing (its colors, the result's size) and the bytes
 * it saw: a look at the photo (an agent's render or check) draws it again
 * apart from the photo, and the model takes seconds to minutes. Only the
 * last one, so it holds one picture.
 */
let last: { key: string; colors: Promise<Picture> } | null = null;

onDeviceLost(() => {
  last = null;
});

/** What the model draws for `input`, `factor` times larger: its colors, opaque. */
async function drawnColors(
  device: GPUDevice,
  input: Picture,
  factor: 2 | 4,
  status: RenderContext['status'],
): Promise<Picture> {
  const { model, draw } = await upscaler(factor, status);
  const { width, height } = input;
  const picture = { width, height, data: await levelsOf(device, input) };
  const key = `${model}:${factor}:${pixelsKey(picture)}`;
  if (last?.key === key) return last.colors;
  const sink = new GpuTileSink(device, width * factor, height * factor);
  const colors = draw(picture, sink).then(
    () => sink.picture,
    (error: unknown) => {
      closePicture(device, sink.picture);
      throw error;
    },
  );
  const before = last;
  const mine = { key, colors };
  last = mine;
  colors.then(
    () =>
      void before?.colors.then(
        (old) => closePicture(device, old),
        () => undefined,
      ),
    () => {
      // A failed drawing isn't kept: the next look tries again.
      if (last === mine) last = before;
    },
  );
  return colors;
}

export const gpuUpscale: GpuRenderer<typeof upscale.props> = async (
  input,
  props,
  { device, scale, status },
) => {
  const factor = upscaleFactor(props);
  // The full-size result must fit what this device edits, the preview's too.
  upscaledSize(input, factor, scale);
  const width = input.width * factor;
  const height = input.height * factor;
  if (scale < 1) return sizedPicture(device, input, width, height);
  const colors = await drawnColors(device, input, factor, status);
  const range = runPixelPass(device, PAST_RANGE, input, {});
  const past = sizedPicture(device, range, width, height);
  const out = runPixelPass(
    device,
    FINISH,
    colors,
    { factor },
    { pictures: { source: input, past } },
  );
  if (past !== range) closePicture(device, past);
  closePicture(device, range);
  return out;
};
