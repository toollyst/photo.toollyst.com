import { BUFFER } from './flags';
import { newPicture, type Picture } from './picture';

/*
 * Worker only. A pass that works out each pixel of a new picture: WGSL for
 * one pixel, `fn pixel(color: vec4f) -> vec4f`, given the input's pixel at
 * the same place (an adjustment), run over the whole picture into a new
 * one. Its numbers come in `values` (a uniform of f32 fields, in the order
 * given); a pass with `table` also reads an array of f32 (curves, lookup
 * tables) with `curve_at`. A pass may read other pictures too (`pictures`,
 * by name) and anywhere in them: `here` is the pixel being worked out,
 * `sample_at` reads a picture between its pixels. Pipelines are made once
 * per shader and device.
 */

/**
 * sRGB's curve both ways, extended: odd around 0, so out-of-gamut values
 * keep their sign. And brightness two ways: Rec. 709 luma (`luma_of`) and
 * Photoshop's gray (`gray601_of`, `adjust/tones.ts`).
 */
export const WGSL_COLOR = /* wgsl */ `
fn linear_of(v: f32) -> f32 {
  let a = abs(v);
  let l = select(pow((a + 0.055) / 1.055, 2.4), a / 12.92, a <= 0.04045);
  return sign(v) * l;
}
fn encoded_of(l: f32) -> f32 {
  let a = abs(l);
  let v = select(1.055 * pow(a, 1.0 / 2.4) - 0.055, a * 12.92, a <= 0.0031308);
  return sign(l) * v;
}
fn signed_pow(v: f32, p: f32) -> f32 {
  return sign(v) * pow(abs(v), p);
}
fn luma_of(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}
fn gray601_of(c: vec3f) -> f32 {
  return dot(c, vec3f(0.299, 0.587, 0.114));
}
`;

/**
 * A curve sampled evenly over 0–1, `count` values from `start` in
 * `table`, read between samples; beyond 0–1 it carries on along its end
 * segments, so values brighter than white keep going instead of clipping.
 * `lut3_at` reads a color table (`size` points per axis, RGB, red
 * fastest, as `core/lut.ts` keeps them) from `start`, blending the 8
 * points around the color as `applyLut` does; the table is defined over
 * 0–1, so colors past it take its edge. Other passes that read a
 * `table` of their own use the same (`WGSL_TABLE_READS`).
 */
export const WGSL_TABLE_READS = /* wgsl */ `
fn curve_at(v: f32, start: u32, count: u32) -> f32 {
  let last = f32(count - 1u);
  let at = v * last;
  let i = u32(clamp(floor(at), 0.0, last - 1.0));
  let a = table[start + i];
  let b = table[start + i + 1u];
  return a + (b - a) * (at - f32(i));
}
fn lut3_point(at: u32) -> vec3f {
  return vec3f(table[at], table[at + 1u], table[at + 2u]);
}
fn lut3_at(c: vec3f, start: u32, size: u32) -> vec3f {
  let last = f32(size - 1u);
  let x = clamp(c, vec3f(0.0), vec3f(1.0)) * last;
  let i = min(floor(x), vec3f(last - 1.0));
  let f = x - i;
  let g = size * 3u;
  let b = size * size * 3u;
  let o = start + (u32(i.b) * size * size + u32(i.g) * size + u32(i.r)) * 3u;
  let c00 = mix(lut3_point(o), lut3_point(o + 3u), f.r);
  let c10 = mix(lut3_point(o + g), lut3_point(o + g + 3u), f.r);
  let c01 = mix(lut3_point(o + b), lut3_point(o + b + 3u), f.r);
  let c11 = mix(lut3_point(o + b + g), lut3_point(o + b + g + 3u), f.r);
  return mix(mix(c00, c10, f.g), mix(c01, c11, f.g), f.b);
}
`;

const WGSL_TABLE = /* wgsl */ `
@group(0) @binding(3) var<storage, read> table: array<f32>;
${WGSL_TABLE_READS}`;

/**
 * `sample_at`: a picture read between its pixels, `p` in pixels with each
 * pixel's center at whole numbers (as `filters/planes.ts`'s `sampleInto`
 * reads them), the four nearest pixels mixed, edges held. `load_at`: one
 * pixel, a place past the edge reading the edge.
 */
export const WGSL_SAMPLE = /* wgsl */ `
fn sample_at(t: texture_2d<f32>, p: vec2f) -> vec4f {
  let last = vec2f(textureDimensions(t)) - 1.0;
  let f = clamp(p, vec2f(0.0), last);
  let i = floor(f);
  let k = f - i;
  let a = vec2u(i);
  let b = vec2u(min(i + 1.0, last));
  let top = mix(textureLoad(t, a, 0), textureLoad(t, vec2u(b.x, a.y), 0), k.x);
  let bottom = mix(textureLoad(t, vec2u(a.x, b.y), 0), textureLoad(t, b, 0), k.x);
  return mix(top, bottom, k.y);
}
fn load_at(t: texture_2d<f32>, p: vec2i) -> vec4f {
  let last = vec2i(textureDimensions(t)) - 1;
  return textureLoad(t, vec2u(clamp(p, vec2i(0), last)), 0);
}
`;

export type PixelPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** The `values` fields, all f32, in order. */
  values: readonly string[];
  /** WGSL: helpers and `fn pixel(color: vec4f) -> vec4f`. */
  code: string;
  /** Reads `table` (an array of f32 given with each run) through `curve_at` or `lut3_at`. */
  table?: boolean;
  /** Other pictures it reads, each a `texture_2d<f32>` of this name. */
  pictures?: readonly string[];
};

/** What a run gives a pass besides its input and values. */
export type PassInputs = {
  /** The pass's `table`. */
  table?: Float32Array;
  /** The pass's `pictures`, by name. */
  pictures?: Record<string, Picture>;
  /** The new picture's size, when not the input's; `color` is then the input's nearest pixel. */
  width?: number;
  height?: number;
};

const WORKGROUP = 16;
/** Where a pass's `pictures` are bound, one after another. */
const FIRST_PICTURE = 4;

function shaderOf(pass: PixelPass): string {
  // A pass without values has no uniform. One with values keeps it in the
  // layout even if it reads none of them: a layout made from the shader
  // leaves out what it never reads.
  const uniform = pass.values.length
    ? `struct Values {
${pass.values.map((name) => `  ${name}: f32,`).join('\n')}
}
@group(0) @binding(2) var<uniform> values: Values;`
    : '';
  const pictures = (pass.pictures ?? [])
    .map(
      (name, i) =>
        `@group(0) @binding(${FIRST_PICTURE + i}) var ${name}: texture_2d<f32>;`,
    )
    .join('\n');
  return /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
${uniform}
${pictures}
var<private> here: vec2u;
${WGSL_COLOR}
${WGSL_SAMPLE}
${pass.table ? WGSL_TABLE : ''}
${pass.code}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  ${pass.values.length ? '_ = values;' : ''}
  let size = textureDimensions(output);
  if (id.x >= size.x || id.y >= size.y) { return; }
  here = id.xy;
  let nearest = min(id.xy, textureDimensions(input) - 1u);
  textureStore(output, id.xy, pixel(textureLoad(input, nearest, 0)));
}
`;
}

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, pass: PixelPass): GPUComputePipeline {
  let made = pipelines.get(device);
  if (!made) {
    made = new Map();
    pipelines.set(device, made);
  }
  const code = shaderOf(pass);
  let pipeline = made.get(code);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: pass.name,
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: pass.name, code }),
        entryPoint: 'main',
      },
    });
    made.set(code, pipeline);
  }
  return pipeline;
}

/**
 * `input` through the pass, as a new picture the same size (or the size
 * given). `table` is the pass's table, or everything else it reads.
 */
export function runPixelPass(
  device: GPUDevice,
  pass: PixelPass,
  input: Picture,
  values: Record<string, number>,
  inputs?: Float32Array | PassInputs,
): Picture {
  const given: PassInputs =
    inputs instanceof Float32Array ? { table: inputs } : (inputs ?? {});
  const { table } = given;
  if (pass.table && !table) throw new Error(`${pass.name} needs its table.`);
  // A buffer the GPU refuses is only logged and reads as zeros: say so.
  if (table && table.byteLength > device.limits.maxStorageBufferBindingSize) {
    throw new Error(
      `This table is too large for the GPU engine yet: ${Math.ceil(table.byteLength / 2 ** 20)} MB, over the GPU's ${Math.floor(device.limits.maxStorageBufferBindingSize / 2 ** 20)} MB.`,
    );
  }
  const pictures = (pass.pictures ?? []).map((name) => {
    const picture = given.pictures?.[name];
    if (!picture) throw new Error(`${pass.name} needs the picture "${name}".`);
    return picture;
  });
  const output = newPicture(
    device,
    given.width ?? input.width,
    given.height ?? input.height,
  );
  // A uniform struct of f32 is padded to 16 bytes.
  const numbers = new Float32Array(Math.ceil(pass.values.length / 4) * 4);
  pass.values.forEach((name, i) => {
    numbers[i] = values[name];
  });
  const uniform = numbers.length
    ? device.createBuffer({
        size: numbers.byteLength,
        usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
      })
    : null;
  if (uniform) device.queue.writeBuffer(uniform, 0, numbers);
  const tableBuffer = table
    ? device.createBuffer({
        size: Math.max(16, table.byteLength),
        usage: BUFFER.STORAGE | BUFFER.COPY_DST,
      })
    : null;
  if (tableBuffer && table) device.queue.writeBuffer(tableBuffer, 0, table);
  const pipeline = pipelineOf(device, pass);
  const encoder = device.createCommandEncoder({ label: pass.name });
  const compute = encoder.beginComputePass();
  compute.setPipeline(pipeline);
  compute.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: input.texture.createView() },
        { binding: 1, resource: output.texture.createView() },
        ...(uniform ? [{ binding: 2, resource: { buffer: uniform } }] : []),
        ...(tableBuffer
          ? [{ binding: 3, resource: { buffer: tableBuffer } }]
          : []),
        ...pictures.map((picture, i) => ({
          binding: FIRST_PICTURE + i,
          resource: picture.texture.createView(),
        })),
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.ceil(output.width / WORKGROUP),
    Math.ceil(output.height / WORKGROUP),
  );
  compute.end();
  device.queue.submit([encoder.finish()]);
  uniform?.destroy();
  tableBuffer?.destroy();
  return output;
}
