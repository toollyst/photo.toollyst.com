import { BUFFER } from './flags';
import { newPicture, type Picture } from './picture';

/*
 * Worker only. A pass that changes each pixel on its own (an adjustment):
 * WGSL for one pixel, `fn pixel(color: vec4f) -> vec4f`, run over the whole
 * picture into a new one. Its numbers come in `values` (a uniform of f32
 * fields, in the order given). Pipelines are made once per shader and
 * device.
 */

/** sRGB's curve both ways, extended: odd around 0, so out-of-gamut values keep their sign. */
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
`;

export type PixelPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** The `values` fields, all f32, in order. */
  values: readonly string[];
  /** WGSL: helpers and `fn pixel(color: vec4f) -> vec4f`. */
  code: string;
};

const WORKGROUP = 16;

function shaderOf(pass: PixelPass): string {
  const fields = pass.values.length
    ? pass.values.map((name) => `  ${name}: f32,`).join('\n')
    : '  unused: f32,';
  return /* wgsl */ `
struct Values {
${fields}
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> values: Values;
${WGSL_COLOR}
${pass.code}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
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
): Picture {
  const output = newPicture(device, input.width, input.height);
  // A uniform struct of f32 is padded to 16 bytes.
  const numbers = new Float32Array(
    Math.max(4, Math.ceil(pass.values.length / 4) * 4),
  );
  pass.values.forEach((name, i) => {
    numbers[i] = values[name];
  });
  const uniform = device.createBuffer({
    size: numbers.byteLength,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(uniform, 0, numbers);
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
        { binding: 2, resource: { buffer: uniform } },
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.ceil(input.width / WORKGROUP),
    Math.ceil(input.height / WORKGROUP),
  );
  compute.end();
  device.queue.submit([encoder.finish()]);
  uniform.destroy();
  return output;
}
