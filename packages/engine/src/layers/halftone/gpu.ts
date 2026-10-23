import { rgbOfHex } from '../../core/color-space';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { shrinkPicture } from '../../render/gpu/resample';
import type { halftone } from './spec';

/*
 * Worker only. Halftone on the GPU (`render.ts`): dots of ink on a turned
 * grid over the paper, each as large as its cell is dark (each cell the
 * mean of the picture it covers), drawn as the canvas draws circles, their
 * edges soft over the last pixel.
 */

const HALFTONE: PixelPass = {
  name: 'halftone',
  values: [
    'step',
    'cos',
    'sin',
    'reach',
    'count',
    'factor',
    'ink_r',
    'ink_g',
    'ink_b',
    'paper_r',
    'paper_g',
    'paper_b',
    'paper_a',
  ],
  pictures: ['small'],
  code: /* wgsl */ `
fn darkness(at: vec2f) -> f32 {
  let last = vec2f(textureDimensions(small)) - 1.0;
  let cell = vec2u(clamp(floor(at / values.step), vec2f(0.0), last));
  let l = luma_of(textureLoad(small, cell, 0).rgb) * 255.0;
  let v = clamp(values.factor * (l - 128.0) + 128.0, 0.0, 255.0);
  return 1.0 - v / 255.0;
}
fn pixel(color: vec4f) -> vec4f {
  let size = vec2f(textureDimensions(input));
  let center = size / 2.0;
  let p = vec2f(here) + 0.5;
  let d = p - center;
  let half = values.reach / 2.0;
  // The pixel on the grid, unturned.
  let u = d.x * values.cos + d.y * values.sin;
  let v = -d.x * values.sin + d.y * values.cos;
  let i0 = i32(round((u + half) / values.step));
  let j0 = i32(round((v + half) / values.step));
  let most = values.step / 2.0 * sqrt(2.0);
  var bare = 1.0;
  for (var j = j0 - 1; j <= j0 + 1; j++) {
    if (j < 0 || j >= i32(values.count)) { continue; }
    for (var i = i0 - 1; i <= i0 + 1; i++) {
      if (i < 0 || i >= i32(values.count)) { continue; }
      let gu = -half + f32(i) * values.step;
      let gv = -half + f32(j) * values.step;
      let dot_at = center + vec2f(gu * values.cos - gv * values.sin, gu * values.sin + gv * values.cos);
      if (any(dot_at < vec2f(-values.step)) || any(dot_at > size + values.step)) { continue; }
      let radius = most * sqrt(darkness(dot_at));
      if (radius < 0.3) { continue; }
      bare *= 1.0 - clamp(radius - distance(p, dot_at) + 0.5, 0.0, 1.0);
    }
  }
  let ink = 1.0 - bare;
  let paper = vec4f(values.paper_r, values.paper_g, values.paper_b, values.paper_a);
  let a = ink + paper.a * (1.0 - ink);
  if (a <= 0.0) { return vec4f(0.0); }
  let inked = vec3f(values.ink_r, values.ink_g, values.ink_b);
  return vec4f((inked * ink + paper.rgb * paper.a * (1.0 - ink)) / a, a);
}
`,
};

/** A color setting as RGBA, 0–1: `#rrggbb`, `#rrggbbaa` or `transparent`. */
function rgbaOf(color: string): [number, number, number, number] {
  if (color === 'transparent') return [0, 0, 0, 0];
  const [r, g, b] = rgbOfHex(color).map((v) => v / 255);
  const alpha =
    color.length === 9
      ? (Number.parseInt(color.slice(7, 9), 16) || 0) / 255
      : 1;
  return [r, g, b, alpha];
}

export const gpuHalftone: GpuRenderer<typeof halftone.props> = (
  input,
  props,
  { device },
) => {
  const { width, height } = input;
  const step = Math.max(2, (Math.min(width, height) * props.size) / 100);
  const small = shrinkPicture(
    device,
    input,
    Math.ceil(width / step),
    Math.ceil(height / step),
  );
  const c = props.contrast * 2.55;
  const theta = (props.angle * Math.PI) / 180;
  const reach = Math.hypot(width, height);
  const [inkR, inkG, inkB] = rgbaOf(props.ink);
  const paper = rgbaOf(props.paper);
  const out = runPixelPass(
    device,
    HALFTONE,
    input,
    {
      step,
      cos: Math.cos(theta),
      sin: Math.sin(theta),
      reach,
      count: Math.ceil(reach / step),
      factor: (259 * (c + 255)) / (255 * (259 - c)),
      ink_r: inkR,
      ink_g: inkG,
      ink_b: inkB,
      paper_r: paper[0],
      paper_g: paper[1],
      paper_b: paper[2],
      paper_a: paper[3],
    },
    { pictures: { small } },
  );
  closePicture(device, small);
  return out;
};
