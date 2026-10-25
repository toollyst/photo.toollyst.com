import {
  COLORIZE_SIDE,
  type ColorizeSettings,
  colorizeGrids,
  colorizeInputOf,
  colorizeIsSlow,
  colorizesNothing,
} from '../../filters/colorize';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  floatsOf,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { colorsOfInput } from './model';
import type { colorize } from './spec';

/*
 * Worker only. Colorize on the GPU (`render.ts`, `filters/colorize.ts`):
 * the picture's luminance squeezed to the 512 × 512 grid on the GPU, the
 * model and the focal points worked out on that grid on the CPU as the
 * 8-bit layer does, then each pixel colored on the GPU from the grids
 * read between their cells, its own lightness kept, unclipped.
 */

const SIDE = COLORIZE_SIDE;

const WGSL_LUMINANCE = /* wgsl */ `
fn luminance_at(p: vec2u) -> f32 {
  let c = textureLoad(input, p, 0).rgb;
  return 0.212671 * linear_of(c.r) + 0.71516 * linear_of(c.g) + 0.072169 * linear_of(c.b);
}
`;

/**
 * The luminance at 512 × 512 (`squeezed`): the mean of the pixels each
 * cell covers, or read between pixels when the picture is smaller.
 */
const SQUEEZE: PixelPass = {
  name: 'colorize squeeze',
  values: ['width', 'height'],
  code: /* wgsl */ `
${WGSL_LUMINANCE}
fn pixel(color: vec4f) -> vec4f {
  let size = vec2f(values.width, values.height);
  let step = size / ${SIDE}.0;
  let start = vec2f(here) * step;
  let end = start + step;
  if (step.x >= 1.0 && step.y >= 1.0) {
    var sum = 0.0;
    var count = 0.0;
    let last = vec2u(min(size, ceil(end)));
    for (var y = u32(floor(start.y)); y < last.y; y++) {
      for (var x = u32(floor(start.x)); x < last.x; x++) {
        sum += luminance_at(vec2u(x, y));
        count += 1.0;
      }
    }
    return vec4f(select(0.0, sum / max(count, 1.0), count > 0.0), 0.0, 0.0, 1.0);
  }
  let top = size - 1.0;
  let p = clamp((start + end) / 2.0 - 0.5, vec2f(0.0), top);
  let i = floor(p);
  let k = p - i;
  let a = vec2u(i);
  let b = vec2u(min(i + 1.0, top));
  let upper = mix(luminance_at(a), luminance_at(vec2u(b.x, a.y)), k.x);
  let lower = mix(luminance_at(vec2u(a.x, b.y)), luminance_at(b), k.x);
  return vec4f(mix(upper, lower, k.y), 0.0, 0.0, 1.0);
}
`,
};

/**
 * Each pixel colored (`colorizeLinear`): a and b from the model's grid or
 * its own color, the focal points' over them, the sliders, then back to
 * RGB at its own lightness. `grid` holds the model's a and b and the focal
 * weight, `focal` the focal points' a and b.
 */
const COLOR: PixelPass = {
  name: 'colorize',
  values: ['width', 'height', 'model', 'focal', 'saturation', 'moveA', 'moveB'],
  pictures: ['grid', 'focal_ab'],
  code: /* wgsl */ `
const XN = 0.950456;
const ZN = 1.088754;
fn lab_f(t: f32) -> f32 {
  if (t > 0.008856) { return pow(t, 1.0 / 3.0); }
  return 7.787 * t + 16.0 / 116.0;
}
fn lab_f_inverse(t: f32) -> f32 {
  if (t > 0.206893) { return t * t * t; }
  return (t - 16.0 / 116.0) / 7.787;
}
fn pixel(color: vec4f) -> vec4f {
  let lin = vec3f(linear_of(color.r), linear_of(color.g), linear_of(color.b));
  let lum = dot(lin, vec3f(0.212671, 0.71516, 0.072169));
  let at = (vec2f(here) + 0.5) / vec2f(values.width, values.height) * ${SIDE}.0 - 0.5;
  let cell = sample_at(grid, at);
  var ab: vec2f;
  if (values.model == 1.0) {
    ab = cell.rg;
  } else {
    let x = dot(lin, vec3f(0.412453, 0.35758, 0.180423)) / XN;
    let z = dot(lin, vec3f(0.019334, 0.119193, 0.950227)) / ZN;
    let fl = lab_f(lum);
    ab = vec2f(500.0 * (lab_f(x) - fl), 200.0 * (fl - lab_f(z)));
  }
  if (values.focal == 1.0 && cell.b > 0.0) {
    ab += (sample_at(focal_ab, at).rg - ab) * cell.b;
  }
  let a = ab.x * values.saturation + values.moveA;
  let b = ab.y * values.saturation + values.moveB;
  // Its own lightness: L = 116 f(Y) − 16, so f(Y) again.
  let fy = lab_f(lum);
  let x = lab_f_inverse(fy + a / 500.0) * XN;
  let y = lab_f_inverse(fy);
  let z = lab_f_inverse(fy - b / 200.0) * ZN;
  let rgb = vec3f(
    3.240479 * x - 1.53715 * y - 0.498535 * z,
    -0.969256 * x + 1.875991 * y + 0.041556 * z,
    0.055648 * x - 0.204043 * y + 1.057311 * z,
  );
  return vec4f(encoded_of(rgb.r), encoded_of(rgb.g), encoded_of(rgb.b), color.a);
}
`,
};

export const gpuColorize: GpuRenderer<typeof colorize.props> = async (
  input,
  props,
  { device, status },
) => {
  const settings: ColorizeSettings = {
    auto: props.auto,
    points: props.points,
    saturation: props.saturation,
    cyanRed: props.cyanRed,
    magentaGreen: props.magentaGreen,
    yellowBlue: props.yellowBlue,
    artifacts: props.artifacts,
  };
  if (colorizesNothing(settings)) return input;
  if (colorizeIsSlow(settings.points)) status('Coloring…');
  const { width, height } = input;
  const squeezed = runPixelPass(
    device,
    SQUEEZE,
    input,
    { width, height },
    { width: SIDE, height: SIDE },
  );
  const cells = await floatsOf(device, squeezed);
  closePicture(device, squeezed);
  const small = new Float32Array(SIDE * SIDE);
  for (let i = 0; i < small.length; i++) small[i] = cells[i * 4];
  const ab = settings.auto
    ? await colorsOfInput(colorizeInputOf(small), status)
    : null;
  const grids = colorizeGrids(small, ab, settings, width, height);
  const grid = new Float32Array(SIDE * SIDE * 4);
  const focal = new Float32Array(SIDE * SIDE * 4);
  for (let i = 0; i < SIDE * SIDE; i++) {
    if (grids.model) {
      grid[i * 4] = grids.model[i * 2];
      grid[i * 4 + 1] = grids.model[i * 2 + 1];
    }
    if (grids.focal) {
      grid[i * 4 + 2] = grids.focal.weight[i];
      focal[i * 4] = grids.focal.ab[i * 2];
      focal[i * 4 + 1] = grids.focal.ab[i * 2 + 1];
    }
  }
  const gridPicture = pictureOfFloats(device, SIDE, SIDE, grid);
  const focalPicture = pictureOfFloats(device, SIDE, SIDE, focal);
  const out = runPixelPass(
    device,
    COLOR,
    input,
    {
      width,
      height,
      model: grids.model ? 1 : 0,
      focal: grids.focal ? 1 : 0,
      saturation: grids.saturation,
      moveA: grids.moveA,
      moveB: grids.moveB,
    },
    { pictures: { grid: gridPicture, focal_ab: focalPicture } },
  );
  closePicture(device, gridPicture);
  closePicture(device, focalPicture);
  return out;
};
