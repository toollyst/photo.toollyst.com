import { BLEND_MODES } from '../../core/blend-modes';
import { BUFFER } from './flags';
import { newPicture, type Picture } from './picture';

/*
 * Worker only. How a layer's picture goes over what is under it, on the
 * GPU (`render/blend.ts` does it in 8 bits): the layer composited with its
 * blend mode (the compositing spec's formulas, which the canvas and
 * Photoshop share), at its opacity, through its mask. Nothing is clipped:
 * the blend formulas run on the values as they are.
 */

const WGSL = /* wgsl */ `
struct Values {
  mode: u32,
  opacity: f32,
  // 0 no mask, 1 the mask picture, 2 a whole mask (fade by opacity alone).
  masked: u32,
  // What is faded in: 0 the layer, 1 the layer composited over below, 2 clear.
  top: u32,
}
@group(0) @binding(0) var below: texture_2d<f32>;
@group(0) @binding(1) var layer: texture_2d<f32>;
@group(0) @binding(2) var mask: texture_2d<f32>;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var<uniform> values: Values;

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
fn clip_color(c: vec3f) -> vec3f {
  let l = lum(c);
  let n = min(c.r, min(c.g, c.b));
  let x = max(c.r, max(c.g, c.b));
  var out = c;
  if (n < 0.0) { out = l + (out - l) * l / (l - n); }
  if (x > 1.0) { out = l + (out - l) * (1.0 - l) / (x - l); }
  return out;
}
fn set_lum(c: vec3f, l: f32) -> vec3f { return clip_color(c + (l - lum(c))); }
fn sat(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
fn set_sat(c: vec3f, s: f32) -> vec3f {
  let n = min(c.r, min(c.g, c.b));
  let x = max(c.r, max(c.g, c.b));
  if (x <= n) { return vec3f(0.0); }
  return (c - n) * s / (x - n);
}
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
fn separable(mode: u32, b: f32, s: f32) -> f32 {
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
    default: { return s; }
  }
}
fn mixed(mode: u32, b: vec3f, s: vec3f) -> vec3f {
  switch mode {
    case 12u: { return set_lum(set_sat(s, sat(b)), lum(b)); }
    case 13u: { return set_lum(set_sat(b, sat(s)), lum(b)); }
    case 14u: { return set_lum(s, lum(b)); }
    case 15u: { return set_lum(b, lum(s)); }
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

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(below);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let b = textureLoad(below, id.xy, 0);
  let s = textureLoad(layer, id.xy, 0);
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

const MODES: readonly string[] = BLEND_MODES.map((mode) => mode.value);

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

type Run = {
  /** Index in `BLEND_MODES`. */
  mode: number;
  /** 0–1. */
  opacity: number;
  masked: 0 | 1 | 2;
  top: 0 | 1 | 2;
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
  const numbers = new ArrayBuffer(16);
  new Uint32Array(numbers, 0, 1)[0] = run.mode;
  new Float32Array(numbers, 4, 1)[0] = run.opacity;
  new Uint32Array(numbers, 8, 2).set([run.masked, run.top]);
  const uniform = device.createBuffer({
    size: 16,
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
 * A pixel layer's picture over its input (`render/blend.ts`'s `blendOver`,
 * the same rules): with its opacity (0–100), blend mode and mask (a picture
 * whose alpha is where the layer shows). A full-strength Normal layer
 * replaces what's below, unless it only holds an overlay, which always goes
 * over its input. A new picture; `below` and `layer` are left to the caller,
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
): Picture {
  if (!overlay && !mask && opacity >= 100 && blend === 'source-over') {
    return layer;
  }
  return runBlend(device, below, layer, mask, {
    mode: Math.max(0, MODES.indexOf(blend)),
    opacity: opacity / 100,
    masked: mask ? 1 : 0,
    top: overlay || blend !== 'source-over' ? 1 : 0,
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
