import {
  BLOCK,
  EDGE_STEP,
  gridOffsetOf,
  noisePlan,
  TEXTURE_STEP,
} from '../../filters/detail';
import { boxBlurPicture } from '../../render/gpu/blur';
import { guidedPicture } from '../../render/gpu/guided';
import { runSumPass, type SumPass } from '../../render/gpu/math/sum';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import { closePicture, type Picture } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { noiseReduction } from './spec';

/*
 * Worker only. Noise reduction on the GPU (`filters/detail.ts`'s
 * `reduceNoise` and `removeJpegArtifacts`), in floats: the JPEG grid found
 * from sums of the steps between pixels and its small steps spread, then
 * the color planes and the brightness each through the guided filter
 * along the brightness's edges.
 */

/**
 * The brightness steps from each pixel to the one before it along an axis
 * (0–255), summed at four positions mod 8 (`part` 0: 0–3, 1: 4–7), as
 * `blockGridOffset` sums them.
 */
function stepsPass(across: boolean, part: number): SumPass {
  const back = across ? 'vec2u(1u, 0u)' : 'vec2u(0u, 1u)';
  const along = across ? 'x' : 'y';
  return {
    name: `block steps ${across ? 'across' : 'down'} ${part}`,
    code: /* wgsl */ `
fn value(color: vec4f) -> vec4f {
  var out = vec4f(0.0);
  if (here.${along} == 0u) { return out; }
  let before = textureLoad(input, here - ${back}, 0);
  let step = abs(gray601_of(color.rgb) - gray601_of(before.rgb)) * 255.0;
  let k = here.${along} % ${BLOCK}u;
  if (k / 4u == ${part}u) { out[k % 4u] = step; }
  return out;
}
`,
  };
}

/** The small steps on the grid spread over the four pixels round them (`deblockAxis`). */
const DEBLOCK: PixelPass = {
  name: 'deblock',
  values: ['across', 'offset'],
  code: /* wgsl */ `
fn at_line(p: vec2i, i: i32) -> vec2i {
  return select(vec2i(p.x, i), vec2i(i, p.y), values.across == 1.0);
}
fn gray_at(p: vec2i) -> f32 { return gray601_of(load_at(input, p).rgb) * 255.0; }
fn pixel(color: vec4f) -> vec4f {
  let p = vec2i(here);
  let size = vec2i(textureDimensions(input));
  let i = select(p.y, p.x, values.across == 1.0);
  let along = select(size.y, size.x, values.across == 1.0);
  let first = select(i32(values.offset), ${BLOCK}, values.offset == 0.0);
  // The grid line this pixel is beside, if any: at - 2 … at + 1.
  let line = i + 2 - ((i + 2 - first) % ${BLOCK} + ${BLOCK}) % ${BLOCK};
  let role = i - line;
  if (line < first || line < 2 || line >= along - 1 || role < -2 || role > 1) { return color; }
  let p1 = load_at(input, at_line(p, line - 2));
  let p0 = load_at(input, at_line(p, line - 1));
  let q0 = load_at(input, at_line(p, line));
  let q1 = load_at(input, at_line(p, line + 1));
  let lp0 = gray601_of(p0.rgb) * 255.0;
  let lq0 = gray601_of(q0.rgb) * 255.0;
  if (abs(lq0 - lp0) >= ${EDGE_STEP}.0) { return color; }
  if (abs(gray601_of(p1.rgb) * 255.0 - lp0) > ${TEXTURE_STEP}.0 || abs(gray601_of(q1.rgb) * 255.0 - lq0) > ${TEXTURE_STEP}.0) {
    return color;
  }
  let d = q0.rgb - p0.rgb;
  // A ramp over p1 p0 | q0 q1: an eighth, three, five, seven eighths.
  let share = array<f32, 4>(1.0 / 8.0, 3.0 / 8.0, -3.0 / 8.0, -1.0 / 8.0);
  return vec4f(color.rgb + d * share[role + 2], color.a);
}
`,
};

/** Brightness and the two color planes: (cb, cr, y) and y again as the guide. */
const PLANES: PixelPass = {
  name: 'noise planes',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let y = gray601_of(color.rgb);
  return vec4f(color.b - y, color.r - y, y, y);
}
`,
};

const REDUCED: PixelPass = {
  name: 'noise reduced',
  values: [
    'color',
    'wide',
    'mix',
    'colorShare',
    'luminance',
    'back',
    'lumaShare',
  ],
  pictures: ['planes', 'colors', 'blotches', 'lights'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let own = textureLoad(planes, here, 0);
  var cb = own.r;
  var cr = own.g;
  var y = own.b;
  if (values.color == 1.0) {
    var f = textureLoad(colors, here, 0).rg;
    if (values.wide == 1.0) {
      f += (textureLoad(blotches, here, 0).rg - f) * values.mix;
    }
    cb += (f.x - cb) * values.colorShare;
    cr += (f.y - cr) * values.colorShare;
  }
  if (values.luminance == 1.0) {
    let soft = textureLoad(lights, here, 0).b;
    let s = soft + (y - soft) * values.back;
    y += (s - y) * values.lumaShare;
  }
  let r = cr + y;
  let b = cb + y;
  let g = (y - 0.299 * r - 0.114 * b) / 0.587;
  return vec4f(r, g, b, color.a);
}
`,
};

/** The block steps evened out across, then down, each where its grid is found. */
async function deblocked(device: GPUDevice, input: Picture): Promise<Picture> {
  let out = input;
  for (const across of [true, false]) {
    const along = across ? out.width : out.height;
    const lines = across ? out.height : out.width;
    const sums: number[] = [];
    for (const part of [0, 1]) {
      sums.push(...(await runSumPass(device, stepsPass(across, part), out)));
    }
    const offset = gridOffsetOf(sums, along, lines);
    if (offset === null) continue;
    const next = runPixelPass(device, DEBLOCK, out, {
      across: across ? 1 : 0,
      offset,
    });
    if (out !== input) closePicture(device, out);
    out = next;
  }
  return out;
}

export const gpuNoiseReduction: GpuRenderer<
  typeof noiseReduction.props
> = async (input, props, { device }) => {
  if (props.luminance <= 0 && props.color <= 0 && !props.jpeg) return input;
  const start = props.jpeg ? await deblocked(device, input) : input;
  const plan = noisePlan(props, start.width, start.height);
  if (!plan.color && !plan.luminance) return start;
  const planes = runPixelPass(device, PLANES, start, {});
  const made: Picture[] = [planes];
  let colors = planes;
  let blotches = planes;
  let lights = planes;
  if (plan.color) {
    const { radius, eps } = plan.color;
    colors = guidedPicture(device, planes, radius, [eps, eps, eps]);
    made.push(colors);
    if (plan.color.wide >= 0.3) {
      blotches = boxBlurPicture(device, colors, plan.color.wide);
      made.push(blotches);
    }
  }
  if (plan.luminance) {
    const { radius, eps } = plan.luminance;
    lights = guidedPicture(device, planes, radius, [eps, eps, eps]);
    made.push(lights);
  }
  const out = runPixelPass(
    device,
    REDUCED,
    start,
    {
      color: plan.color ? 1 : 0,
      wide: plan.color && plan.color.wide >= 0.3 ? 1 : 0,
      mix: plan.color?.mix ?? 0,
      colorShare: plan.color?.share ?? 0,
      luminance: plan.luminance ? 1 : 0,
      back: plan.luminance?.back ?? 0,
      lumaShare: plan.luminance?.share ?? 0,
    },
    { pictures: { planes, colors, blotches, lights } },
  );
  for (const picture of made) closePicture(device, picture);
  if (start !== input) closePicture(device, start);
  return out;
};
