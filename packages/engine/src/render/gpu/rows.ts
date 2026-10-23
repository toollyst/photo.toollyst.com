import { BUFFER } from './flags';
import { WGSL_COLOR } from './pass';
import { newPicture, type Picture } from './picture';

/*
 * Worker only. A pass that walks each row of a picture from one end to the
 * other, one thread a row, for filters whose pixels hang on the ones
 * before them along the row (Wind's streaks): WGSL for a row,
 * `fn row(y: i32)`, reading the input anywhere with `load0(p)` (its edge
 * pixel past its edges) and writing the new picture's pixels with
 * `put(p, color)`. It must write every pixel of its row. Its numbers come
 * in `values` (f32, in order). Pipelines are made once per shader and
 * device.
 */

export type RowPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** The `values` fields, all f32, in order. */
  values: readonly string[];
  /** WGSL: helpers and `fn row(y: i32)`. */
  code: string;
};

const WORKGROUP = 64;

function shaderOf(pass: RowPass): string {
  const uniform = pass.values.length
    ? `struct Values {
${pass.values.map((name) => `  ${name}: f32,`).join('\n')}
}
@group(0) @binding(2) var<uniform> values: Values;`
    : '';
  return /* wgsl */ `
@group(0) @binding(0) var input0: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
${uniform}
fn load0(p: vec2i) -> vec4f {
  let size = vec2i(textureDimensions(input0));
  return textureLoad(input0, clamp(p, vec2i(0), size - 1), 0);
}
fn put(p: vec2i, color: vec4f) {
  textureStore(output, vec2u(p), color);
}
${WGSL_COLOR}
${pass.code}
@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  ${pass.values.length ? '_ = values;' : ''}
  if (id.x >= textureDimensions(output).y) { return; }
  row(i32(id.x));
}
`;
}

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, pass: RowPass): GPUComputePipeline {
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

/** `input` through the pass, row by row, as a new picture the same size. */
export function runRowPass(
  device: GPUDevice,
  pass: RowPass,
  input: Picture,
  values: Record<string, number> = {},
): Picture {
  const output = newPicture(device, input.width, input.height);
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
      ],
    }),
  );
  compute.dispatchWorkgroups(Math.ceil(input.height / WORKGROUP));
  compute.end();
  device.queue.submit([encoder.finish()]);
  uniform?.destroy();
  return output;
}
