import { BUFFER, MAP_READ } from '../flags';
import { WGSL_COLOR } from '../pass';
import type { Picture } from '../picture';

/*
 * Worker only. A pass that adds up four numbers over every pixel of a
 * picture (`fn value(color: vec4f) -> vec4f`, `here` the pixel, the
 * picture `input`, `WGSL_COLOR`'s helpers at hand) and hands the sums
 * back: Photoshop's Average, the steps of a JPEG's block grid.
 * Each workgroup sums its share in its own memory; the shares are added
 * on the CPU in doubles, so a 24 MP sum loses nothing a float would.
 */

export type SumPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** WGSL: `fn value(color: vec4f) -> vec4f`. */
  code: string;
};

const WORKGROUP = 256;
const MOST_WORKGROUPS = 512;

function shaderOf(pass: SumPass): string {
  return /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> sums: array<vec4f>;
var<workgroup> local: array<vec4f, ${WORKGROUP}>;
var<private> here: vec2u;
${WGSL_COLOR}
${pass.code}
@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(local_invocation_index) index: u32,
  @builtin(workgroup_id) group: vec3u,
  @builtin(num_workgroups) groups: vec3u,
) {
  let size = textureDimensions(input);
  let total = size.x * size.y;
  var sum = vec4f(0.0);
  for (var p = group.x * ${WORKGROUP}u + index; p < total; p += groups.x * ${WORKGROUP}u) {
    here = vec2u(p % size.x, p / size.x);
    sum += value(textureLoad(input, here, 0));
  }
  local[index] = sum;
  workgroupBarrier();
  for (var half = ${WORKGROUP / 2}u; half > 0u; half /= 2u) {
    if (index < half) { local[index] += local[index + half]; }
    workgroupBarrier();
  }
  if (index == 0u) { sums[group.x] = local[0]; }
}
`;
}

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, pass: SumPass): GPUComputePipeline {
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

/** The pass's four sums over `input`. */
export async function runSumPass(
  device: GPUDevice,
  pass: SumPass,
  input: Picture,
): Promise<[number, number, number, number]> {
  const groups = Math.max(
    1,
    Math.min(
      MOST_WORKGROUPS,
      Math.ceil((input.width * input.height) / WORKGROUP),
    ),
  );
  const bytes = groups * 16;
  const sums = device.createBuffer({
    size: bytes,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
  });
  const read = device.createBuffer({
    size: bytes,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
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
        { binding: 1, resource: { buffer: sums } },
      ],
    }),
  );
  compute.dispatchWorkgroups(groups);
  compute.end();
  encoder.copyBufferToBuffer(sums, 0, read, 0, bytes);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const shares = new Float32Array(read.getMappedRange().slice(0));
  read.unmap();
  read.destroy();
  sums.destroy();
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < shares.length; i++) out[i % 4] += shares[i];
  return out;
}
