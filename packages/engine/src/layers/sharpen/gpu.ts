import { deblurCorrection } from '../../filters/deblur';
import { blurPicture, boxBlurPicture } from '../../render/gpu/blur';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { PropsOf } from '../../schema';
import type { sharpen } from './spec';

/*
 * Worker only. Sharpen on the GPU (`filters/detail.ts`'s `sharpenPixels`
 * says what each setting does), in floats: the picture's difference from
 * its blur (or, removing a lens or motion blur, from what deconvolving it
 * gives), held to the overshoot Detail allows, kept to edges by Masking,
 * faded in the shadows and highlights, its grain smoothed by Reduce
 * Noise. Deconvolving still runs on the CPU, in floats.
 */

type Props = PropsOf<typeof sharpen.props>;

/** The picture's edges (`edgeMask` before its spread) in red, its gray in green. */
const FEATURES: PixelPass = {
  name: 'sharpen features',
  values: ['low', 'span'],
  code: /* wgsl */ `
fn gray_at(dx: i32, dy: i32) -> f32 {
  return gray601_of(load_at(input, vec2i(here) + vec2i(dx, dy)).rgb);
}
fn pixel(color: vec4f) -> vec4f {
  let gx = gray_at(1, 0) - gray_at(-1, 0);
  let gy = gray_at(0, 1) - gray_at(0, -1);
  let t = clamp((length(vec2f(gx, gy)) - values.low) / values.span, 0.0, 1.0);
  return vec4f(t * t * (3.0 - 2.0 * t), gray601_of(color.rgb), 0.0, 1.0);
}
`,
};

/** What each channel would gain: the picture less its soft copy. */
const DIFFERENCE: PixelPass = {
  name: 'sharpen difference',
  values: [],
  pictures: ['soft'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(color.rgb - textureLoad(soft, here, 0).rgb, 1.0);
}
`,
};

const SHARPEN: PixelPass = {
  name: 'sharpen',
  values: [
    'gain',
    'limit',
    'threshold',
    'masked',
    'noise',
    'shadowFade',
    'highlightFade',
    'dark',
    'bright',
  ],
  pictures: ['soft', 'edges', 'light', 'grain'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  var share = 1.0;
  if (values.masked == 1.0) {
    share = min(1.0, textureLoad(edges, here, 0).r * 3.0);
  }
  if (values.shadowFade > 0.0 || values.highlightFade > 0.0) {
    let l = textureLoad(light, here, 0).g;
    let in_shadow = max(0.0, 1.0 - l / values.dark);
    let in_light = max(0.0, 1.0 - (1.0 - l) / values.bright);
    share *= max(0.0, 1.0 - values.shadowFade * in_shadow - values.highlightFade * in_light);
  }
  var diff = color.rgb - textureLoad(soft, here, 0).rgb;
  if (values.noise > 0.0) {
    diff += (textureLoad(grain, here, 0).rgb - diff) * values.noise;
  }
  let held = clamp(diff * values.gain, vec3f(-values.limit), vec3f(values.limit));
  let kept = select(held, vec3f(0.0), abs(diff) < vec3f(values.threshold));
  return vec4f(color.rgb + kept * share, color.a);
}
`,
};

/**
 * The picture less what deconvolving its brightness by the lens or motion
 * blur adds (`render.ts`'s `undone`), worked out on the CPU in floats.
 */
async function undone(
  device: GPUDevice,
  input: Picture,
  props: Props,
  reach: number,
): Promise<Picture> {
  const { width, height } = input;
  const data = await floatsOf(device, input);
  const light = new Float32Array(width * height);
  for (let p = 0; p < light.length; p++) {
    const i = p * 4;
    light[p] =
      (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) * 255;
  }
  const correction = deblurCorrection(
    light,
    width,
    height,
    props.remove === 'motion'
      ? { kind: 'motion', length: reach * 2, angle: props.angle }
      : { kind: 'lens', radius: reach },
  );
  for (let p = 0; p < light.length; p++) {
    for (let c = 0; c < 3; c++) data[p * 4 + c] -= correction[p] / 255;
  }
  return pictureOfFloats(device, width, height, data);
}

export const gpuSharpen: GpuRenderer<typeof sharpen.props> = async (
  input,
  props,
  { device, scale, status },
) => {
  if (props.amount === 0) return input;
  const reach = props.radius * scale;
  const removes = props.remove === 'lens' || props.remove === 'motion';
  if (removes) status('Removing the blur…');
  const soft = removes
    ? await undone(device, input, props, reach)
    : blurPicture(device, input, reach);
  const made: Picture[] = soft === input ? [] : [soft];
  const fades = props.shadowFade > 0 || props.highlightFade > 0;
  let edges = input;
  let light = input;
  if (props.masking > 0 || fades) {
    const low = ((props.masking / 100) * 60) / 255;
    const features = runPixelPass(device, FEATURES, input, {
      low,
      span: Math.max(4 / 255, low * 0.5),
    });
    if (props.masking > 0) {
      edges = boxBlurPicture(device, features, Math.max(1, reach));
      made.push(edges);
    }
    if (fades) {
      light = boxBlurPicture(device, features, Math.max(1, reach * 2));
      made.push(light);
    }
    closePicture(device, features);
  }
  let smooth = input;
  if (props.noise > 0) {
    const diff = runPixelPass(
      device,
      DIFFERENCE,
      input,
      {},
      {
        pictures: { soft },
      },
    );
    smooth = boxBlurPicture(device, diff, Math.max(0.6, reach * 0.5));
    closePicture(device, diff);
    made.push(smooth);
  }
  const limit =
    props.detail >= 100 ? 1e30 : (6 + (props.detail / 100) ** 2 * 120) / 255;
  const out = runPixelPass(
    device,
    SHARPEN,
    input,
    {
      gain: props.amount / 100,
      limit,
      threshold: props.threshold / 255,
      masked: props.masking > 0 ? 1 : 0,
      noise: props.noise / 100,
      shadowFade: props.shadowFade / 100,
      highlightFade: props.highlightFade / 100,
      dark: Math.max(1, (props.shadowTone / 100) * 255) / 255,
      bright: Math.max(1, (props.highlightTone / 100) * 255) / 255,
    },
    { pictures: { soft, edges, light, grain: smooth } },
  );
  for (const picture of made) closePicture(device, picture);
  return out;
};
