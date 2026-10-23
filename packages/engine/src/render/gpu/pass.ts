import { BUFFER } from './flags';
import { newPicture, type Picture } from './picture';

/*
 * Worker only. A pass that changes each pixel on its own (an adjustment):
 * WGSL for one pixel, `fn pixel(color: vec4f) -> vec4f`, run over the whole
 * picture into a new one. Its numbers come in `values` (a uniform of f32
 * fields, in the order given); a pass with `table` also reads an array of
 * f32 (curves, lookup tables) with `curve_at`. Pipelines are made once per
 * shader and device.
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

export type PixelPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** The `values` fields, all f32, in order. */
  values: readonly string[];
  /** WGSL: helpers and `fn pixel(color: vec4f) -> vec4f`. */
  code: string;
  /** Reads `table` (an array of f32 given with each run) through `curve_at` or `lut3_at`. */
  table?: boolean;
};

const WORKGROUP = 16;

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
  return /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
${uniform}
${WGSL_COLOR}
${pass.table ? WGSL_TABLE : ''}
${pass.code}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  ${pass.values.length ? '_ = values;' : ''}
  let size = textureDimensions(input);
  if (id.x >= size.x || id.y >= size.y) { return; }
  textureStore(output, id.xy, pixel(textureLoad(input, id.xy, 0)));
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

/** `input` through the pass, as a new picture the same size. */
export function runPixelPass(
  device: GPUDevice,
  pass: PixelPass,
  input: Picture,
  values: Record<string, number>,
  table?: Float32Array,
): Picture {
  if (pass.table && !table) throw new Error(`${pass.name} needs its table.`);
  const output = newPicture(device, input.width, input.height);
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
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.ceil(input.width / WORKGROUP),
    Math.ceil(input.height / WORKGROUP),
  );
  compute.end();
  device.queue.submit([encoder.finish()]);
  uniform?.destroy();
  tableBuffer?.destroy();
  return output;
}
