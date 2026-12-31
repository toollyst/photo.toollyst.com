import { boxMeanPicture } from './blur';
import { exactBoxMean } from './math/exact-box';
import { WGSL_F64, WGSL_GRAY601_D } from './math/f64';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';

/*
 * Worker only. The Kuwahara filter on the GPU (`filters/stylize.ts`'s
 * `oilPaint`): each pixel the mean of whichever of the four boxes at its
 * corners has the least spread of brightness, so flat parts flatten and
 * edges stay sharp. Box means of the color, the brightness and its square.
 * `kuwaharaLevels` works on levels (0–255) to the bit as `oilPaint` does
 * on floats: the gray and its square worked out in doubles and stored as
 * floats, the boxes' means exact (`exact-box.ts`) and the spreads
 * compared in doubles, so it picks the box the CPU picks (in f32 two
 * spreads a hair apart, or equal, pick either).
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

/** Levels (the input times `gain`) and their exact gray; or the gray squared. */
const LEVEL_LIGHT: PixelPass = {
  name: 'kuwahara levels',
  values: ['gain', 'squared'],
  code: /* wgsl */ `
${WGSL_F64}
${WGSL_GRAY601_D}
fn pixel(color: vec4f) -> vec4f {
  let c = color * values.gain;
  let l = gray601_d(c.rgb);
  if (values.squared == 1.0) { return vec4f(f32_of_d(d_mul(l, l)), 0.0, 0.0, 0.0); }
  return vec4f(c.rgb, f32_of_d(l));
}
`,
};

const KUWAHARA_LEVELS: PixelPass = {
  name: 'kuwahara exact',
  values: ['half', 'gain'],
  pictures: ['means', 'squares'],
  code: /* wgsl */ `
${WGSL_F64}
fn pixel(color: vec4f) -> vec4f {
  let h = i32(values.half);
  var best = vec3f(0.0);
  var least = vec2u(0u);
  for (var k = 0; k < 4; k++) {
    let at = vec2i(here) + vec2i(select(-h, h, k % 2 == 1), select(-h, h, k >= 2));
    let mean = load_at(means, at);
    let m = d_of_f32(mean.a);
    let spread = d_sub(d_of_f32(load_at(squares, at).r), d_mul(m, m));
    if (k == 0 || d_less(spread, least)) {
      least = spread;
      best = mean.rgb;
    }
  }
  return vec4f(best, color.a * values.gain);
}
`,
};

/**
 * `picture` (its values times `gain`: 255 for a picture of 0–1) painted
 * in strokes `radius` pixels wide, as levels, to the bit as `oilPaint`
 * paints floats; a new picture.
 */
export function kuwaharaLevels(
  device: GPUDevice,
  picture: Picture,
  radius: number,
  gain = 1,
): Picture {
  const r = Math.max(1, Math.round(radius));
  const half = Math.max(1, Math.round(r / 2));
  const light = runPixelPass(device, LEVEL_LIGHT, picture, {
    gain,
    squared: 0,
  });
  const squared = runPixelPass(device, LEVEL_LIGHT, picture, {
    gain,
    squared: 1,
  });
  const means = exactBoxMean(device, light, half, 4);
  const squares = exactBoxMean(device, squared, half, 1);
  closePicture(device, light);
  closePicture(device, squared);
  const out = runPixelPass(
    device,
    KUWAHARA_LEVELS,
    picture,
    { half, gain },
    { pictures: { means, squares } },
  );
  closePicture(device, means);
  closePicture(device, squares);
  return out;
}
