import {
  guidedUpright,
  lensCorrect,
  measureLines,
  type Upright,
} from '../../filters/lens';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, levelsOf } from '../../render/gpu/picture';
import { onPlanes } from '../../render/gpu/planes';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { guideLines, type lensCorrection } from './spec';

/*
 * Worker only. Lens Correction on the GPU (`render.ts`): the lens's
 * distortion, perspective, fringes and vignetting worked out by the same
 * `lensCorrect` on the CPU in floats, in light (`onPlanes`, a bridge until
 * it has its own passes), Upright read from the 8-bit picture as the
 * 8-bit engine reads it; then purple and green fringes cleared on the GPU
 * (`defringe`), unrounded.
 */

/** `filters/lens.ts`'s `defringe`, in levels of 255. */
const DEFRINGE: PixelPass = {
  name: 'defringe',
  values: ['purple', 'green'],
  code: /* wgsl */ `
fn luma_at(p: vec2i) -> f32 {
  return dot(load_at(input, p).rgb * 255.0, vec3f(0.299, 0.587, 0.114));
}
fn within(hue: f32, low: f32, high: f32) -> f32 {
  let d = select(select(0.0, hue - high, hue > high), low - hue, hue < low);
  return max(0.0, 1.0 - d / 20.0);
}
fn pixel(color: vec4f) -> vec4f {
  let c = color.rgb * 255.0;
  let most = max(c.r, max(c.g, c.b));
  let least = min(c.r, min(c.g, c.b));
  if (most - least < 8.0) { return color; }
  let at = vec2i(here);
  let l = luma_at(at);
  var edge = 0.0;
  for (var dy = -2; dy <= 2; dy++) {
    for (var dx = -2; dx <= 2; dx++) {
      edge = max(edge, abs(luma_at(at + vec2i(dx, dy)) - l));
    }
  }
  let near = min(1.0, edge / 60.0);
  if (near == 0.0) { return color; }
  let d = most - least;
  var hue: f32;
  if (most == c.r) {
    hue = (c.g - c.b) / d * 60.0;
  } else if (most == c.g) {
    hue = ((c.b - c.r) / d + 2.0) * 60.0;
  } else {
    hue = ((c.r - c.g) / d + 4.0) * 60.0;
  }
  if (hue < 0.0) { hue += 360.0; }
  let k = near * max(
    values.purple / 100.0 * within(hue, 260.0, 320.0),
    values.green / 100.0 * within(hue, 80.0, 160.0),
  );
  if (k <= 0.0) { return color; }
  return vec4f((c + (vec3f(l) - c) * k) / 255.0, color.a);
}
`,
};

export const gpuLensCorrection: GpuRenderer<
  typeof lensCorrection.props
> = async (input, props, { device }) => {
  const { width, height } = input;
  const upright = props.upright as Upright;
  const measured =
    upright === 'off'
      ? null
      : upright === 'guided'
        ? guidedUpright(
            guideLines(props.guides),
            width,
            height,
            props.distortion,
          )
        : measureLines(await levelsOf(device, input), width, height);
  // In light, so a corner lightened is lightened as the lens darkened it.
  const corrected = await onPlanes(
    device,
    input,
    (planes) => lensCorrect(planes, { ...props, upright }, measured),
    true,
  );
  if (props.purple <= 0 && props.green <= 0) return corrected;
  const out = runPixelPass(device, DEFRINGE, corrected, {
    purple: props.purple,
    green: props.green,
  });
  closePicture(device, corrected);
  return out;
};
