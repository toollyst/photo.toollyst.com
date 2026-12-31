import { rgbOfHex } from '../../core/color/color-space';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { clouds } from './spec';

/*
 * Worker only. Clouds and fibers on the GPU (`filters/render.ts`'s
 * `clouds`): the same lattice hash (all arithmetic mod 2³², so the same
 * bits), smooth value noise and fractal sums, in floats.
 */

/**
 * `filters/render.ts`'s `hash` adds `seed × 2147483647` to the lattice
 * terms before truncating to 32 bits; for a whole place that is the
 * seed's term truncated alone (exact for whole seeds and halves). Each
 * octave's term goes to the pass as two 16-bit halves (a float holds
 * them exactly).
 */
function seedTerm(seed: number): [number, number] {
  const term = ((seed * 2147483647) | 0) >>> 0;
  return [term >>> 16, term & 0xffff];
}

const CLOUDS: PixelPass = {
  name: 'clouds',
  values: [
    'cell',
    'octaves',
    'rough',
    'fibers',
    'fr',
    'fg',
    'fb',
    'tr',
    'tg',
    'tb',
  ],
  table: true,
  code: /* wgsl */ `
fn lattice(x: i32, y: i32, octave: u32) -> f32 {
  let seed = u32(table[octave * 2u]) * 65536u + u32(table[octave * 2u + 1u]);
  var h = u32(x) * 374761393u + u32(y) * 668265263u + seed;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return f32(h) / 4294967295.0;
}
fn fade(t: f32) -> f32 {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}
fn value_noise(x: f32, y: f32, octave: u32) -> f32 {
  let x0 = floor(x);
  let y0 = floor(y);
  let tx = fade(x - x0);
  let ty = fade(y - y0);
  let i = i32(x0);
  let j = i32(y0);
  let a = lattice(i, j, octave);
  let b = lattice(i + 1, j, octave);
  let c = lattice(i, j + 1, octave);
  let d = lattice(i + 1, j + 1, octave);
  let top = a + (b - a) * tx;
  let bottom = c + (d - c) * tx;
  return top + (bottom - top) * ty;
}
// Octaves from \`first\` in the table (each its seed term), each twice as
// fine and \`roughness\` as strong.
fn fractal(x: f32, y: f32, octaves: u32, first: u32, roughness: f32) -> f32 {
  var sum = 0.0;
  var weight = 1.0;
  var total = 0.0;
  var f = 1.0;
  for (var o = 0u; o < octaves; o++) {
    sum += value_noise(x * f, y * f, first + o) * weight;
    total += weight;
    weight *= roughness;
    f *= 2.0;
  }
  return sum / total;
}
fn pixel(color: vec4f) -> vec4f {
  let u = f32(here.x) / values.cell;
  let v = f32(here.y) / values.cell;
  let octaves = u32(values.octaves);
  var n: f32;
  if (values.fibers == 1.0) {
    // Stretched tall, and wobbled across by a second noise (its three
    // octaves after the clouds' in the table).
    let wobble = fractal(u, v / 8.0, 3u, octaves, 0.5);
    n = fractal(u * 4.0 + wobble * 2.0, v / 6.0, octaves, 0u, values.rough);
  } else {
    n = fractal(u, v, octaves, 0u, values.rough);
  }
  // Spread the noise's middle out, as Photoshop's clouds fill the range.
  n = clamp((n - 0.5) * 1.8 + 0.5, 0.0, 1.0);
  let dark = vec3f(values.fr, values.fg, values.fb);
  let light = vec3f(values.tr, values.tg, values.tb);
  return vec4f(dark + (light - dark) * n, 1.0);
}
`,
};

export const gpuClouds: GpuRenderer<typeof clouds.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const octaves = Math.max(1, Math.min(10, Math.round(props.detail)));
  const seeds = [
    ...Array.from({ length: octaves }, (_, o) => props.seed + o * 101),
    ...Array.from({ length: 3 }, (_, o) => props.seed + 7 + o * 101),
  ];
  const table = Float32Array.from(seeds.flatMap(seedTerm));
  const from = rgbOfHex(props.from).map((v) => v / 255);
  const to = rgbOfHex(props.to).map((v) => v / 255);
  return runPixelPass(
    device,
    CLOUDS,
    input,
    {
      cell: Math.max(1, (Math.min(width, height) * props.size) / 100),
      octaves,
      rough: 0.3 + (props.roughness / 100) * 0.5,
      fibers: props.fibers ? 1 : 0,
      fr: from[0],
      fg: from[1],
      fb: from[2],
      tr: to[0],
      tg: to[1],
      tb: to[2],
    },
    table,
  );
};
