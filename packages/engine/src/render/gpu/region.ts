import type { RegionValues } from '../../layers/region';
import { boxBlurPicture } from './blur';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';

/*
 * Worker only. A layer kept to part of the picture on the GPU
 * (`render/mask/region.ts` does it in 8 bits): the frame's rectangle or ellipse
 * as how much of each pixel it covers, softened by the soft edge (the
 * canvas draws it as a shadow, a Gaussian of half the blur), and the
 * layer's picture over the input only there (or only outside it).
 */

/** How much of each pixel the frame covers, in every channel. */
const COVERAGE: PixelPass = {
  name: 'region coverage',
  values: ['x0', 'y0', 'x1', 'y1', 'ellipse'],
  code: /* wgsl */ `
fn inside(p: vec2f) -> f32 {
  let c = vec2f(values.x0 + values.x1, values.y0 + values.y1) / 2.0;
  let r = max(vec2f(values.x1 - values.x0, values.y1 - values.y0) / 2.0, vec2f(1e-6));
  let d = (p - c) / r;
  return select(0.0, 1.0, dot(d, d) <= 1.0);
}
fn pixel(color: vec4f) -> vec4f {
  let at = vec2f(here);
  if (values.ellipse == 0.0) {
    // The rectangle's overlap with the pixel's square.
    let w = max(0.0, min(at.x + 1.0, values.x1) - max(at.x, values.x0));
    let h = max(0.0, min(at.y + 1.0, values.y1) - max(at.y, values.y0));
    return vec4f(w * h);
  }
  // The ellipse: 4 × 4 samples in the pixel.
  var sum = 0.0;
  for (var j = 0u; j < 4u; j++) {
    for (var i = 0u; i < 4u; i++) {
      sum += inside(at + (vec2f(f32(i), f32(j)) + 0.5) / 4.0);
    }
  }
  return vec4f(sum / 16.0);
}
`,
};

/** The layer's picture over the input where the mask (or its outside) is. */
const KEPT: PixelPass = {
  name: 'region',
  values: ['outside'],
  pictures: ['effected', 'mask'],
  code: /* wgsl */ `
fn pixel(below: vec4f) -> vec4f {
  let m = textureLoad(mask, here, 0).a;
  let s = textureLoad(effected, here, 0);
  let sa = s.a * select(m, 1.0 - m, values.outside == 1.0);
  let a = sa + below.a * (1.0 - sa);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((s.rgb * sa + below.rgb * below.a * (1.0 - sa)) / a, a);
}
`,
};

/**
 * `effected` kept where the region says, over the untouched `input`
 * (`withinRegion`): everywhere, the effected picture itself. A new
 * picture, or `effected`; both inputs are left to the caller.
 */
export function regionPicture(
  device: GPUDevice,
  input: Picture,
  effected: Picture,
  region: RegionValues,
): Picture {
  if (region.scope === 'all' || effected === input) return effected;
  const { width, height } = input;
  const { area } = region;
  const shape = runPixelPass(device, COVERAGE, input, {
    x0: area.x * width,
    y0: area.y * height,
    x1: (area.x + area.width) * width,
    y1: (area.y + area.height) * height,
    ellipse: region.shape === 'ellipse' ? 1 : 0,
  });
  const blur = (Math.min(width, height) * region.feather) / 100;
  const mask = boxBlurPicture(device, shape, blur / 2);
  if (mask !== shape) closePicture(device, shape);
  const out = runPixelPass(
    device,
    KEPT,
    input,
    { outside: region.scope === 'outside' ? 1 : 0 },
    { pictures: { effected, mask } },
  );
  closePicture(device, mask);
  return out;
}
