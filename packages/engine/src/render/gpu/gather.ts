import { BUFFER } from './flags';
import { WGSL_COLOR, WGSL_TABLE_READS } from './pass';
import { newPicture, type Picture } from './picture';

/*
 * Worker only. A pass that makes each pixel of a new picture from any
 * pixels of its inputs: WGSL for one pixel, `fn pixel(p: vec2i) -> vec4f`,
 * reading input i at any place with `load<i>(p)` (its edge pixel past its
 * edges, as a blur reads) and asking whether a place is inside it with
 * `has<i>(p)`. What one picture's pixels need from their neighbours or
 * from another picture (a shift, a window, two masks mixed, a gradient
 * worked out where each pixel is) is one of these. Its numbers come in
 * `values` (f32, in order); with `table` it also reads an array of f32,
 * with `curve_at` (`pass.ts`) or by index. Pipelines are made once per
 * shader and device.
 */

export type GatherPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** How many pictures it reads: `input0`, `input1` … */
  inputs: number;
  /** The `values` fields, all f32, in order. */
  values: readonly string[];
  /** WGSL: helpers and `fn pixel(p: vec2i) -> vec4f`. */
  code: string;
  /** Reads `table`, an array of f32 given with each run. */
  table?: boolean;
};

const WORKGROUP = 16;

function shaderOf(pass: GatherPass): string {
  const n = pass.inputs;
  const inputs = Array.from(
    { length: n },
    (_, i) => /* wgsl */ `
@group(0) @binding(${i}) var input${i}: texture_2d<f32>;
fn has${i}(p: vec2i) -> bool {
  let size = vec2i(textureDimensions(input${i}));
  return all(p >= vec2i(0)) && all(p < size);
}
fn load${i}(p: vec2i) -> vec4f {
  let size = vec2i(textureDimensions(input${i}));
  return textureLoad(input${i}, clamp(p, vec2i(0), size - 1), 0);
}`,
  ).join('\n');
  const uniform = pass.values.length
    ? `struct Values {
${pass.values.map((name) => `  ${name}: f32,`).join('\n')}
}
@group(0) @binding(${n + 1}) var<uniform> values: Values;`
    : '';
  const table = pass.table
    ? `@group(0) @binding(${n + 2}) var<storage, read> table: array<f32>;
${WGSL_TABLE_READS}`
    : '';
  return /* wgsl */ `
${inputs}
@group(0) @binding(${n}) var output: texture_storage_2d<rgba32float, write>;
${uniform}
${table}
${WGSL_COLOR}
${pass.code}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  ${pass.values.length ? '_ = values;' : ''}
  let size = textureDimensions(output);
  if (id.x >= size.x || id.y >= size.y) { return; }
  textureStore(output, id.xy, pixel(vec2i(id.xy)));
}
`;
}

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, pass: GatherPass): GPUComputePipeline {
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
 * A new `width` × `height` picture, each pixel from the pass over
 * `inputs` (as many as the pass reads, any sizes). The inputs are left to
 * the caller.
 */
export function runGatherPass(
  device: GPUDevice,
  pass: GatherPass,
  inputs: readonly Picture[],
  width: number,
  height: number,
  values: Record<string, number> = {},
  table?: Float32Array,
): Picture {
  if (inputs.length !== pass.inputs) {
    throw new Error(`${pass.name} reads ${pass.inputs} pictures.`);
  }
  if (pass.table && !table) throw new Error(`${pass.name} needs its table.`);
  const output = newPicture(device, width, height);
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
  const tableBuffer =
    pass.table && table
      ? device.createBuffer({
          size: Math.max(16, table.byteLength),
          usage: BUFFER.STORAGE | BUFFER.COPY_DST,
        })
      : null;
  if (tableBuffer && table) device.queue.writeBuffer(tableBuffer, 0, table);
  const n = pass.inputs;
  const pipeline = pipelineOf(device, pass);
  const encoder = device.createCommandEncoder({ label: pass.name });
  const compute = encoder.beginComputePass();
  compute.setPipeline(pipeline);
  compute.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        ...inputs.map((input, i) => ({
          binding: i,
          resource: input.texture.createView(),
        })),
        { binding: n, resource: output.texture.createView() },
        ...(uniform ? [{ binding: n + 1, resource: { buffer: uniform } }] : []),
        ...(tableBuffer
          ? [{ binding: n + 2, resource: { buffer: tableBuffer } }]
          : []),
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.ceil(width / WORKGROUP),
    Math.ceil(height / WORKGROUP),
  );
  compute.end();
  device.queue.submit([encoder.finish()]);
  uniform?.destroy();
  tableBuffer?.destroy();
  return output;
}

/**
 * `picture` seen through a `width` × `height` window whose corner is at
 * (`x`, `y`) in it: clear where the window runs past it. A part cut out
 * (the window inside), or a part put back in a bigger clear picture (the
 * window around it, its corner negative).
 */
export function windowOf(
  device: GPUDevice,
  picture: Picture,
  x: number,
  y: number,
  width: number,
  height: number,
): Picture {
  return runGatherPass(device, WINDOW, [picture], width, height, { x, y });
}

const WINDOW: GatherPass = {
  name: 'window',
  inputs: 1,
  values: ['x', 'y'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let at = p + vec2i(i32(values.x), i32(values.y));
  if (!has0(at)) { return vec4f(0.0); }
  return load0(at);
}
`,
};
