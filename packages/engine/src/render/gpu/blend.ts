import {
  BLEND_TIE,
  type BlendMode,
  DISSOLVE_SAMPLES,
  DIVIDE_FLOOR,
  FLOAT_BLENDS,
} from '../../core/color/blend-modes';
import { BUFFER } from './flags';
import { WGSL_HASH } from './math/hash';
import { newPicture, type Picture } from './picture';

/*
 * Worker only. How a layer's picture goes over what is under it, on the
 * GPU (`render/blend.ts` does it in 8 bits, with the canvas's 16 modes):
 * the layer composited with its blend mode, any of Photoshop's 27 (the
 * formulas of `core/color/blend-modes.ts`), at its opacity, through its mask.
 * Past 0–1 (the user's decision, 2026-10-23, RT-121), as Photoshop splits
 * them: the modes it runs at 32 bits (`FLOAT_BLENDS`: Normal, Multiply,
 * Darken, Lighten, Difference, Linear Dodge, Subtract, Divide, Darker and
 * Lighter Color, Hue, Saturation, Color, Luminosity) run on the values as
 * they are, nothing clipped; for Hue, Saturation, Color and Luminosity
 * the color clip keeps only its clip toward 0, which keeps the hue's
 * order, never one above 1, which would turn a bright color round. The
 * others mix their inputs as they are in 0–1 (Photoshop's 16 bits); what
 * goes in and out of the mix, the opacity and the mask stay float.
 * Dissolve shows each full-size pixel whole or not at all by the layer's
 * seed (`dissolveShare`); a preview's pixel, the share of those under it.
 * `core/color/blend-modes.ts`'s `blendColors` is the same rule on the CPU.
 */

/** Each mode's number in the shader (`blend_channel`'s too). */
export const BLEND_CODES: Record<BlendMode, number> = {
  'source-over': 0,
  multiply: 1,
  screen: 2,
  overlay: 3,
  darken: 4,
  lighten: 5,
  'color-dodge': 6,
  'color-burn': 7,
  'hard-light': 8,
  'soft-light': 9,
  difference: 10,
  exclusion: 11,
  hue: 12,
  saturation: 13,
  color: 14,
  luminosity: 15,
  dissolve: 16,
  'linear-burn': 17,
  'darker-color': 18,
  'linear-dodge': 19,
  'lighter-color': 20,
  'vivid-light': 21,
  'linear-light': 22,
  'pin-light': 23,
  'hard-mix': 24,
  subtract: 25,
  divide: 26,
};

/**
 * The separable modes' formulas for one channel (`core/color/blend-modes.ts`'s
 * `SEPARABLE_BLENDS`), by `BLEND_CODES`' number, on the values as given:
 * Normal (and Dissolve where it shows, and a mode with no formula here)
 * is the source. The blend clips the modes Photoshop runs at 16 bits to
 * 0–1 first; an SVG filter's feBlend takes them as they are.
 */
export const WGSL_BLEND_CHANNEL = /* wgsl */ `
const TIE: f32 = ${BLEND_TIE};
const DIVIDE_FLOOR: f32 = ${DIVIDE_FLOOR};
fn dodge(b: f32, s: f32) -> f32 {
  if (b == 0.0) { return 0.0; }
  if (s >= 1.0) { return 1.0; }
  return min(1.0, b / (1.0 - s));
}
fn burn(b: f32, s: f32) -> f32 {
  if (b >= 1.0) { return 1.0; }
  if (s <= 0.0) { return 0.0; }
  return 1.0 - min(1.0, (1.0 - b) / s);
}
fn hard_light(b: f32, s: f32) -> f32 {
  if (s <= 0.5) { return b * 2.0 * s; }
  let t = 2.0 * s - 1.0;
  return b + t - b * t;
}
fn soft_light(b: f32, s: f32) -> f32 {
  if (s <= 0.5) { return b - (1.0 - 2.0 * s) * b * (1.0 - b); }
  let d = select(sqrt(b), ((16.0 * b - 12.0) * b + 4.0) * b, b <= 0.25);
  return b + (2.0 * s - 1.0) * (d - b);
}
fn blend_channel(mode: u32, b: f32, s: f32) -> f32 {
  switch mode {
    case 1u: { return b * s; }
    case 2u: { return b + s - b * s; }
    case 3u: { return hard_light(s, b); }
    case 4u: { return min(b, s); }
    case 5u: { return max(b, s); }
    case 6u: { return dodge(b, s); }
    case 7u: { return burn(b, s); }
    case 8u: { return hard_light(b, s); }
    case 9u: { return soft_light(b, s); }
    case 10u: { return abs(b - s); }
    case 11u: { return b + s - 2.0 * b * s; }
    case 17u: { return max(0.0, b + s - 1.0); }
    case 19u: { return b + s; }
    case 21u: {
      if (s <= 0.0) { return 0.0; }
      if (s >= 1.0) { return 1.0; }
      if (s <= 0.5) { return burn(b, 2.0 * s); }
      return dodge(b, 2.0 * s - 1.0);
    }
    case 22u: { return clamp(b + 2.0 * s - 1.0, 0.0, 1.0); }
    case 23u: {
      if (s <= 0.5) { return min(b, 2.0 * s); }
      return max(b, 2.0 * s - 1.0);
    }
    case 24u: { return select(0.0, 1.0, b > 0.0 && b + s >= 1.0 - TIE); }
    case 25u: { return b - s; }
    case 26u: { return b / max(s, DIVIDE_FLOOR); }
    // Normal, and Dissolve where it shows.
    default: { return s; }
  }
}
`;

/** The modes that keep their inputs past 0–1, as the shader asks it. */
const RUNS_ON_FLOATS = [...FLOAT_BLENDS]
  .map((mode) => `mode == ${BLEND_CODES[mode as BlendMode]}u`)
  .join(' || ');

const WGSL = /* wgsl */ `
struct Values {
  mode: u32,
  opacity: f32,
  // 0 no mask, 1 the mask picture, 2 a whole mask (fade by opacity alone).
  masked: u32,
  // What is faded in: 0 the layer, 1 the layer composited over below, 2 clear,
  // 3 the layer as below changed: blended by color alone, its alpha faded in.
  top: u32,
  // Dissolve's: the layer's seed, and full-size pixels to one of these.
  seed: u32,
  per_pixel: f32,
  pad0: u32,
  pad1: u32,
}
@group(0) @binding(0) var below: texture_2d<f32>;
@group(0) @binding(1) var layer: texture_2d<f32>;
@group(0) @binding(2) var mask: texture_2d<f32>;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var<uniform> values: Values;
${WGSL_HASH}
${WGSL_BLEND_CHANNEL}
const SAMPLES: i32 = ${DISSOLVE_SAMPLES};

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
fn clip_color(c: vec3f) -> vec3f {
  let l = lum(c);
  let n = min(c.r, min(c.g, c.b));
  if (n >= 0.0) { return c; }
  // Toward 0 only; a luminosity at or below 0 leaves its gray.
  return l + (c - l) * select(0.0, l / (l - n), l > 0.0);
}
fn set_lum(c: vec3f, l: f32) -> vec3f { return clip_color(c + (l - lum(c))); }
fn sat(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
fn set_sat(c: vec3f, s: f32) -> vec3f {
  let n = min(c.r, min(c.g, c.b));
  let x = max(c.r, max(c.g, c.b));
  if (x <= n) { return vec3f(0.0); }
  return (c - n) * s / (x - n);
}
fn runs_on_floats(mode: u32) -> bool { return ${RUNS_ON_FLOATS}; }
fn separable(mode: u32, b_in: f32, s_in: f32) -> f32 {
  var b = b_in;
  var s = s_in;
  if (!runs_on_floats(mode)) {
    b = clamp(b, 0.0, 1.0);
    s = clamp(s, 0.0, 1.0);
  }
  return blend_channel(mode, b, s);
}
fn mixed(mode: u32, b: vec3f, s: vec3f) -> vec3f {
  switch mode {
    case 12u: { return set_lum(set_sat(s, sat(b)), lum(b)); }
    case 13u: { return set_lum(set_sat(b, sat(s)), lum(b)); }
    case 14u: { return set_lum(s, lum(b)); }
    case 15u: { return set_lum(b, lum(s)); }
    case 18u: { return select(b, s, lum(s) < lum(b) - TIE); }
    case 20u: { return select(b, s, lum(s) > lum(b) + TIE); }
    default: {
      return vec3f(
        separable(mode, b.r, s.r),
        separable(mode, b.g, s.g),
        separable(mode, b.b, s.b),
      );
    }
  }
}

// The source (alpha as) composited over the backdrop with the mode;
// straight color out.
fn over(b: vec4f, s: vec4f, alpha: f32) -> vec4f {
  let sa = s.a * alpha;
  let cs = (1.0 - b.a) * s.rgb + b.a * mixed(values.mode, b.rgb, s.rgb);
  let a = sa + b.a * (1.0 - sa);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((sa * cs + b.a * b.rgb * (1.0 - sa)) / a, a);
}

// below × (1 − k) + top × k, in premultiplied color.
fn faded(b: vec4f, t: vec4f, k: f32) -> vec4f {
  let a = b.a * (1.0 - k) + t.a * k;
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((b.rgb * b.a * (1.0 - k) + t.rgb * t.a * k) / a, a);
}

// The full-size pixels under this one along a side: [first, past).
fn under_span(at: u32) -> vec2i {
  let k = values.per_pixel;
  let first = i32(ceil(f32(at) * k - 0.5));
  let past = i32(ceil((f32(at) + 1.0) * k - 0.5));
  if (past > first) { return vec2i(first, past); }
  // A picture larger than full size: the one its middle is on.
  let middle = i32(floor((f32(at) + 0.5) * k));
  return vec2i(middle, middle + 1);
}

// The share of this pixel a Dissolve layer covering it by \`cover\` shows
// over: of the full-size pixels under it (evenly, at most SAMPLES a side),
// those whose threshold is below \`cover\` (\`core/color/blend-modes.ts\`).
fn dissolve_share(here: vec2u, cover: f32) -> f32 {
  let xs = under_span(here.x);
  let ys = under_span(here.y);
  let span = vec2i(xs.y - xs.x, ys.y - ys.x);
  let m = min(span, vec2i(SAMPLES));
  var shown = 0;
  for (var j = 0; j < m.y; j++) {
    let y = ys.x + ((2 * j + 1) * span.y) / (2 * m.y);
    for (var i = 0; i < m.x; i++) {
      let x = xs.x + ((2 * i + 1) * span.x) / (2 * m.x);
      // 24 bits: a float holds them exactly, as on the CPU.
      let threshold = f32(hash_bits(u32(x), u32(y), values.seed) >> 8u) * 5.9604644775390625e-8;
      if (threshold < cover) { shown++; }
    }
  }
  return f32(shown) / f32(m.x * m.y);
}

// Below as a layer left it, blended onto it: its color by the mode, and how
// see-through it is, each as far as the opacity and the mask say.
fn changed(b: vec4f, s: vec4f, at: vec2u) -> vec4f {
  let k = select(1.0, textureLoad(mask, at, 0).a, values.masked == 1u) * values.opacity;
  let mixed_in = faded(b, s, k);
  if (values.mode == 0u) { return mixed_in; }
  var share = k;
  if (values.mode == 16u) { share = dissolve_share(at, k); }
  return vec4f(mix(b.rgb, mixed(values.mode, b.rgb, s.rgb), share), mixed_in.a);
}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(below);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let b = textureLoad(below, id.xy, 0);
  let s = textureLoad(layer, id.xy, 0);
  if (values.top == 3u) {
    textureStore(output, id.xy, changed(b, s, id.xy));
    return;
  }
  if (values.mode == 16u) {
    // Dissolve: where it shows, the layer whole over what is under it.
    var k = values.opacity;
    if (values.masked != 0u) {
      k = select(1.0, textureLoad(mask, id.xy, 0).a, values.masked == 1u) * values.opacity;
    }
    let share = dissolve_share(id.xy, s.a * k);
    textureStore(output, id.xy, faded(b, over(b, vec4f(s.rgb, 1.0), 1.0), share));
    return;
  }
  if (values.masked == 0u) {
    textureStore(output, id.xy, over(b, s, values.opacity));
    return;
  }
  let k = select(1.0, textureLoad(mask, id.xy, 0).a, values.masked == 1u) * values.opacity;
  var top = s;
  if (values.top == 1u) { top = over(b, s, 1.0); }
  if (values.top == 2u) { top = vec4f(0.0); }
  textureStore(output, id.xy, faded(b, top, k));
}
`;

const pipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

function pipelineOf(device: GPUDevice): GPUComputePipeline {
  let pipeline = pipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'blend',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'blend', code: WGSL }),
        entryPoint: 'main',
      },
    });
    pipelines.set(device, pipeline);
  }
  return pipeline;
}

/**
 * Where a Dissolve layer is: its seed (`dissolveSeed`, from its id) and
 * the picture's scale (`GpuContext.scale`), so a preview shows the
 * full-size pattern.
 */
export type DissolvePlace = { seed: number; scale: number };

const FULL_SIZE: DissolvePlace = { seed: 0, scale: 1 };

type Run = {
  /** `BLEND_CODES`'s number. */
  mode: number;
  /** 0–1. */
  opacity: number;
  masked: 0 | 1 | 2;
  top: 0 | 1 | 2 | 3;
  place?: DissolvePlace;
};

/** One run of the blend shader into a new picture the size of `below`. */
function runBlend(
  device: GPUDevice,
  below: Picture,
  layer: Picture,
  mask: Picture | null,
  run: Run,
): Picture {
  const output = newPicture(device, below.width, below.height);
  const place = run.place ?? FULL_SIZE;
  const numbers = new ArrayBuffer(32);
  new Uint32Array(numbers, 0, 1)[0] = run.mode;
  new Float32Array(numbers, 4, 1)[0] = run.opacity;
  new Uint32Array(numbers, 8, 3).set([run.masked, run.top, place.seed >>> 0]);
  new Float32Array(numbers, 20, 1)[0] = 1 / place.scale;
  const uniform = device.createBuffer({
    size: 32,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(uniform, 0, numbers);
  const pipeline = pipelineOf(device);
  const encoder = device.createCommandEncoder({ label: 'blend' });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: below.texture.createView() },
        { binding: 1, resource: layer.texture.createView() },
        // Without a mask any picture fills the slot; it is not read.
        { binding: 2, resource: (mask ?? layer).texture.createView() },
        { binding: 3, resource: output.texture.createView() },
        { binding: 4, resource: { buffer: uniform } },
      ],
    }),
  );
  pass.dispatchWorkgroups(
    Math.ceil(below.width / 16),
    Math.ceil(below.height / 16),
  );
  pass.end();
  device.queue.submit([encoder.finish()]);
  uniform.destroy();
  return output;
}

/**
 * `layer`, which is `below` as a layer left it, blended onto it
 * (`render/blend.ts`'s `blendChange`, the same rules, all 27 modes): what
 * was see-through stays as see-through. A new picture unless `layer`
 * itself is returned; the others are left to the caller.
 */
export function changedPictures(
  device: GPUDevice,
  below: Picture,
  layer: Picture,
  opacity: number,
  blend: string,
  mask: Picture | null = null,
  place: DissolvePlace = FULL_SIZE,
): Picture {
  if (!mask && opacity >= 100 && blend === 'source-over') return layer;
  return runBlend(device, below, layer, mask, {
    mode: BLEND_CODES[blend as BlendMode] ?? 0,
    opacity: opacity / 100,
    masked: mask ? 1 : 2,
    top: 3,
    place,
  });
}

/**
 * What a layer draws over its input (`render/blend.ts`'s `blendOver`,
 * the same rules, all 27 modes): with its opacity (0–100), blend mode and
 * mask (a picture whose alpha is where the layer shows); a Dissolve
 * layer's pattern by its `place`. A full-strength Normal layer replaces
 * what's below, unless it only holds an overlay, which always goes over
 * its input. A new picture; `below` and `layer` are left to the caller,
 * unless `layer` itself is returned.
 */
export function blendPictures(
  device: GPUDevice,
  below: Picture,
  layer: Picture,
  opacity: number,
  blend: string,
  overlay = false,
  mask: Picture | null = null,
  place: DissolvePlace = FULL_SIZE,
): Picture {
  if (!overlay && !mask && opacity >= 100 && blend === 'source-over') {
    return layer;
  }
  return runBlend(device, below, layer, mask, {
    mode: BLEND_CODES[blend as BlendMode] ?? 0,
    opacity: opacity / 100,
    masked: mask ? 1 : 0,
    top: overlay || blend !== 'source-over' ? 1 : 0,
    place,
  });
}

/**
 * `below` × (1 − m) + `above` × m in premultiplied color, m the mask's
 * alpha (whole when null) × opacity (0–100): one picture faded into
 * another, clear parts and all (`render/blend.ts`'s `mixedInto`). A new
 * picture; both are left to the caller.
 */
export function mixedPictures(
  device: GPUDevice,
  below: Picture,
  above: Picture,
  opacity: number,
  mask: Picture | null,
): Picture {
  return runBlend(device, below, above, mask, {
    mode: 0,
    opacity: opacity / 100,
    masked: mask ? 1 : 2,
    top: 0,
  });
}

/**
 * `below` with what `region` covers (its alpha) cut away down to `floor`
 * (clear when null): where a knockout layer draws (`render/blend.ts`'s
 * `knockedOut`). A new picture; the others are left to the caller.
 */
export function knockedOutPicture(
  device: GPUDevice,
  below: Picture,
  floor: Picture | null,
  region: Picture,
): Picture {
  return runBlend(device, below, floor ?? below, region, {
    mode: 0,
    opacity: 1,
    masked: 1,
    top: floor ? 0 : 2,
  });
}
