import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { seededRandom } from '../../render/random';
import type { glitch } from './spec';

/*
 * Worker only. Glitch on the GPU (`render.ts`): red and blue slid apart,
 * torn bands of that copied sideways over it in turn (the same seeded
 * bands, listed in the table: top, height and shift), and scanlines of
 * see-through black over it all.
 */

const GLITCH: PixelPass = {
  name: 'glitch',
  values: ['shift', 'slices', 'gap', 'dark'],
  table: true,
  code: /* wgsl */ `
fn split(x: i32, y: u32) -> vec4f {
  let last = i32(textureDimensions(input).x) - 1;
  let own = textureLoad(input, vec2u(u32(x), y), 0);
  let s = i32(values.shift);
  let red = textureLoad(input, vec2u(u32(min(last, x + s)), y), 0).r;
  let blue = textureLoad(input, vec2u(u32(max(0, x - s)), y), 0).b;
  return vec4f(red, own.g, blue, own.a);
}
fn over(top: vec4f, below: vec4f) -> vec4f {
  let a = top.a + below.a * (1.0 - top.a);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((top.rgb * top.a + below.rgb * below.a * (1.0 - top.a)) / a, a);
}
fn pixel(color: vec4f) -> vec4f {
  let width = i32(textureDimensions(input).x);
  let x = i32(here.x);
  let y = f32(here.y);
  var out = split(x, here.y);
  for (var k = 0u; k < u32(values.slices); k++) {
    let top = table[k * 3u];
    let height = table[k * 3u + 1u];
    let moved = x - i32(table[k * 3u + 2u]);
    if (y >= top && y < top + height && moved >= 0 && moved < width) {
      out = over(split(moved, here.y), out);
    }
  }
  if (values.dark > 0.0 && here.y % u32(values.gap * 2.0) < u32(values.gap)) {
    out = over(vec4f(0.0, 0.0, 0.0, values.dark), out);
  }
  return out;
}
`,
};

export const gpuGlitch: GpuRenderer<typeof glitch.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const shift = Math.round((width * props.split) / 100);
  const tear = (width * props.tear) / 100;
  const bands: number[] = [];
  if (props.slices && tear) {
    const next = seededRandom(props.seed);
    for (let i = 0; i < props.slices; i++) {
      const y = Math.floor(next() * height);
      const h = Math.max(1, Math.floor(next() * height * 0.06));
      const dx = Math.round((next() * 2 - 1) * tear);
      bands.push(y, h, dx);
    }
  }
  if (!shift && !bands.length && !props.scanlines) return input;
  return runPixelPass(
    device,
    GLITCH,
    input,
    {
      shift,
      slices: bands.length / 3,
      gap: Math.max(2, Math.round(height / 360)),
      dark: (props.scanlines / 100) * 0.45,
    },
    { table: new Float32Array(bands.length ? bands : [0, 0, 0]) },
  );
};
