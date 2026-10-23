import {
  CLARITY_EPS,
  HAZE_EPS,
  hazeRadius,
  hazeScale,
  isNeutralPresence,
  MIN_TRANSMISSION,
  presenceSizes,
  smallHaze,
} from '../../adjust/presence';
import { boxBlurPicture } from '../../render/gpu/blur';
import { guidedPicture } from '../../render/gpu/guided';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import type { presence } from './spec';

/*
 * Worker only. Texture, clarity and dehaze on the GPU
 * (`adjust/presence.ts`), in floats: the haze is measured on a small copy
 * on the CPU (finding the air sorts its pixels) and laid back onto the
 * picture's edges with the guided filter on the GPU; clarity's large
 * shapes and texture's band are the guided filter and two blurs of the
 * brightness.
 */

type Props = PropsOf<typeof presence.props>;

/** The picture `scale` times its size, nearest pixels (`shrunk`). */
const SHRINK: PixelPass = {
  name: 'presence shrink',
  values: ['scale'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let last = vec2f(textureDimensions(input)) - 1.0;
  return textureLoad(input, vec2u(min(last, floor(vec2f(here) / values.scale))), 0);
}
`,
};

/** The small haze read at full size in red, the brightness to guide it in alpha. */
const HAZE_UP: PixelPass = {
  name: 'presence haze',
  values: ['scale'],
  pictures: ['haze'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let h = sample_at(haze, (vec2f(here) + 0.5) * values.scale - 0.5).r;
  return vec4f(h, 0.0, 0.0, luma_of(color.rgb));
}
`,
};

const DEHAZE: PixelPass = {
  name: 'dehaze',
  values: ['k', 'air0', 'air1', 'air2', 'least'],
  pictures: ['haze'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let amount = clamp(textureLoad(haze, here, 0).r, 0.0, 1.0);
  let air = vec3f(values.air0, values.air1, values.air2);
  if (values.k > 0.0) {
    let t = max(values.least, 1.0 - 0.95 * values.k * amount);
    return vec4f((color.rgb - air) / t + air, color.a);
  }
  // More haze: toward the air, most where there is haze already.
  let toward = -values.k * (0.3 + 0.7 * amount) * 0.8;
  return vec4f(color.rgb + (air - color.rgb) * toward, color.a);
}
`,
};

/** The brightness in every channel, for its filters. */
const BRIGHTNESS: PixelPass = {
  name: 'presence brightness',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(luma_of(color.rgb)); }
`,
};

/** Clarity's local contrast in the midtones and texture's band, added to each channel. */
const DETAIL: PixelPass = {
  name: 'presence detail',
  values: ['clarity', 'texture'],
  pictures: ['base', 'fine', 'coarse'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let l = luma_of(color.rgb);
  // midtoneShare: none at black or white, nor past them.
  let midtones = max(0.0, 1.0 - (2.0 * l - 1.0) * (2.0 * l - 1.0));
  let shift = values.clarity * (l - textureLoad(base, here, 0).r) * midtones
    + values.texture * (textureLoad(fine, here, 0).r - textureLoad(coarse, here, 0).r);
  return vec4f(color.rgb + shift, color.a);
}
`,
};

async function dehazed(
  device: GPUDevice,
  input: Picture,
  dehaze: number,
): Promise<Picture> {
  const { width, height } = input;
  const scale = hazeScale(width, height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const small = runPixelPass(
    device,
    SHRINK,
    input,
    { scale },
    { width: w, height: h },
  );
  const floats = await floatsOf(device, small);
  closePicture(device, small);
  const rgb = new Float32Array(w * h * 3);
  for (let p = 0; p < w * h; p++) {
    rgb.set(floats.subarray(p * 4, p * 4 + 3), p * 3);
  }
  const { air, haze } = smallHaze(rgb, w, h);
  const hazes = new Float32Array(w * h * 4);
  for (let p = 0; p < w * h; p++) hazes[p * 4] = haze[p];
  const smallPicture = pictureOfFloats(device, w, h, hazes);
  const planes = runPixelPass(
    device,
    HAZE_UP,
    input,
    { scale },
    { pictures: { haze: smallPicture } },
  );
  closePicture(device, smallPicture);
  const refined = guidedPicture(device, planes, hazeRadius(width, height), [
    HAZE_EPS,
    HAZE_EPS,
    HAZE_EPS,
  ]);
  closePicture(device, planes);
  const out = runPixelPass(
    device,
    DEHAZE,
    input,
    {
      k: dehaze / 100,
      air0: air[0],
      air1: air[1],
      air2: air[2],
      least: MIN_TRANSMISSION,
    },
    { pictures: { haze: refined } },
  );
  closePicture(device, refined);
  return out;
}

function detail(device: GPUDevice, input: Picture, props: Props): Picture {
  const sizes = presenceSizes(input.width, input.height);
  const brightness = runPixelPass(device, BRIGHTNESS, input, {});
  const made: Picture[] = [brightness];
  const base = props.clarity
    ? guidedPicture(device, brightness, sizes.clarity, [
        CLARITY_EPS,
        CLARITY_EPS,
        CLARITY_EPS,
      ])
    : brightness;
  const fine = props.texture
    ? boxBlurPicture(device, brightness, sizes.fine)
    : brightness;
  const coarse = props.texture
    ? boxBlurPicture(device, brightness, sizes.coarse)
    : brightness;
  for (const picture of [base, fine, coarse]) {
    if (!made.includes(picture)) made.push(picture);
  }
  const out = runPixelPass(
    device,
    DETAIL,
    input,
    { clarity: props.clarity / 100, texture: props.texture / 100 },
    { pictures: { base, fine, coarse } },
  );
  for (const picture of made) closePicture(device, picture);
  return out;
}

export const gpuPresence: GpuRenderer<typeof presence.props> = async (
  input,
  props,
  { device },
) => {
  if (isNeutralPresence(props)) return input;
  let out = input;
  if (props.dehaze) out = await dehazed(device, input, props.dehaze);
  if (props.texture || props.clarity) {
    const next = detail(device, out, props);
    if (out !== input) closePicture(device, out);
    out = next;
  }
  return out;
};
