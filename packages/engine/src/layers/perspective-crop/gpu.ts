import { parseAspect } from '../../core/place/geometry';
import {
  quadOf,
  straightenedSize,
  straightening,
} from '../../filters/perspective';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { perspectiveCrop as spec } from './spec';

/*
 * Worker only. Perspective Crop on the GPU (`filters/perspective.ts`'s
 * `perspectiveCrop`): each pixel of the straight rectangle read back
 * through the same homography, `n` × `n` samples averaged where the part
 * shrinks, each between pixels, in floats on premultiplied color.
 */

const STRAIGHTEN: PixelPass = {
  name: 'perspective crop',
  values: ['h0', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'n'],
  code: /* wgsl */ `
fn texel(x: i32, y: i32) -> vec4f {
  let c = textureLoad(input, vec2u(u32(x), u32(y)), 0);
  return vec4f(c.rgb * c.a, c.a);
}
fn pixel(color: vec4f) -> vec4f {
  let size = vec2f(textureDimensions(input));
  let last = vec2i(textureDimensions(input)) - 1;
  let n = i32(values.n);
  var sum = vec4f(0.0);
  var count = 0;
  for (var j = 0; j < n; j++) {
    for (var i = 0; i < n; i++) {
      let u = f32(here.x) + (f32(i) + 0.5) / values.n;
      let v = f32(here.y) + (f32(j) + 0.5) / values.n;
      let w = values.h6 * u + values.h7 * v + values.h8;
      let p = vec2f(
        (values.h0 * u + values.h1 * v + values.h2) / w,
        (values.h3 * u + values.h4 * v + values.h5) / w,
      ) - 0.5;
      if (p.x < -0.5 || p.y < -0.5 || p.x > size.x - 0.5 || p.y > size.y - 0.5) {
        continue;
      }
      let a = clamp(vec2i(floor(p)), vec2i(0), last);
      let b = min(a + 1, last);
      let t = clamp(p - vec2f(a), vec2f(0.0), vec2f(1.0));
      let top = mix(texel(a.x, a.y), texel(b.x, a.y), t.x);
      let bottom = mix(texel(a.x, b.y), texel(b.x, b.y), t.x);
      sum += mix(top, bottom, t.y);
      count++;
    }
  }
  if (count == 0 || sum.a <= 0.0) { return vec4f(0.0); }
  return vec4f(sum.rgb / sum.a, sum.a / f32(count));
}
`,
};

export const gpuPerspectiveCrop: GpuRenderer<typeof spec.props> = (
  input,
  { top, bottom, aspect },
  { device },
) => {
  const quad = quadOf(top, bottom, input.width, input.height);
  const size = straightenedSize(quad, parseAspect(aspect));
  const { h, samples } = straightening(quad, size.width, size.height);
  if (!h) throw new Error('The four corners don’t make a shape to straighten.');
  const values: Record<string, number> = { n: samples };
  h.forEach((v, i) => {
    values[`h${i}`] = v;
  });
  return runPixelPass(device, STRAIGHTEN, input, values, size);
};
