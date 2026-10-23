import { boxMeanPicture } from './blur';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';

/*
 * Worker only. The Kuwahara filter on the GPU (`filters/stylize.ts`'s
 * `oilPaint`): each pixel the mean of whichever of the four boxes at its
 * corners has the least spread of brightness, so flat parts flatten and
 * edges stay sharp. Box means of the color, the brightness and its square.
 */

/** Color and brightness, and brightness squared, for their box means. */
const LIGHT: PixelPass = {
  name: 'kuwahara light',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(color.rgb, gray601_of(color.rgb)); }
`,
};
const SQUARED: PixelPass = {
  name: 'kuwahara squared',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { let l = gray601_of(color.rgb); return vec4f(l * l); }
`,
};

const KUWAHARA: PixelPass = {
  name: 'kuwahara',
  values: ['half'],
  pictures: ['means', 'squares'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let h = i32(values.half);
  var best = vec3f(0.0);
  var least = 3.4e38;
  for (var k = 0; k < 4; k++) {
    let at = vec2i(here) + vec2i(select(-h, h, k % 2 == 1), select(-h, h, k >= 2));
    let mean = load_at(means, at);
    let spread = load_at(squares, at).r - mean.a * mean.a;
    if (spread < least) {
      least = spread;
      best = mean.rgb;
    }
  }
  return vec4f(best, color.a);
}
`,
};

/** `picture` painted in strokes `radius` pixels wide; a new picture. */
export function kuwaharaPicture(
  device: GPUDevice,
  picture: Picture,
  radius: number,
): Picture {
  const r = Math.max(1, Math.round(radius));
  const half = Math.max(1, Math.round(r / 2));
  const light = runPixelPass(device, LIGHT, picture, {});
  const squared = runPixelPass(device, SQUARED, picture, {});
  const means = boxMeanPicture(device, light, half);
  const squares = boxMeanPicture(device, squared, half);
  closePicture(device, light);
  closePicture(device, squared);
  const out = runPixelPass(
    device,
    KUWAHARA,
    picture,
    { half },
    { pictures: { means, squares } },
  );
  closePicture(device, means);
  closePicture(device, squares);
  return out;
}
