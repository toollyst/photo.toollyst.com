import { BUFFER, MAP_READ } from './flags';
import type { Picture } from './picture';

/*
 * Worker only. A pass that counts the picture's pixels into bins (a
 * histogram) and hands the counts back: WGSL for one pixel,
 * `fn count(color: vec4f)`, calling `tally(bin)` for each bin it counts
 * in. `byte_of(v)` is a channel as an 8-bit picture holds it (clipped to
 * 0–1, rounded to the nearest level, as `bitmapOf` rounds), so counts of
 * levels match the 8-bit engine's. Each workgroup counts its share in its
 * own memory first, then adds it to the whole once.
 */

export type CountPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** How many bins, at most 4096. */
  bins: number;
  /** WGSL: helpers and `fn count(color: vec4f)`. */
  code: string;
};

const WORKGROUP = 256;
/** Enough workgroups to fill a GPU; each walks the picture in strides. */
const MOST_WORKGROUPS = 512;

function shaderOf(pass: CountPass): string {
  return /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> counts: array<atomic<u32>>;
var<workgroup> local: array<atomic<u32>, ${pass.bins}>;
fn tally(bin: u32) {
  atomicAdd(&local[bin], 1u);
}
fn byte_of(v: f32) -> u32 {
  return u32(round(clamp(v, 0.0, 1.0) * 255.0));
}
${pass.code}
@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(local_invocation_index) index: u32,
  @builtin(workgroup_id) group: vec3u,
  @builtin(num_workgroups) groups: vec3u,
) {
  let size = textureDimensions(input);
  let total = size.x * size.y;
  for (var p = group.x * ${WORKGROUP}u + index; p < total; p += groups.x * ${WORKGROUP}u) {
    count(textureLoad(input, vec2u(p % size.x, p / size.x), 0));
  }
  workgroupBarrier();
  for (var bin = index; bin < ${pass.bins}u; bin += ${WORKGROUP}u) {
    let seen = atomicLoad(&local[bin]);
    if (seen > 0u) { atomicAdd(&counts[bin], seen); }
  }
}
`;
}

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, pass: CountPass): GPUComputePipeline {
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

/** The pass's counts over `input`, one per bin. */
export async function runCountPass(
  device: GPUDevice,
  pass: CountPass,
  input: Picture,
): Promise<Uint32Array> {
  const bytes = pass.bins * 4;
  const counts = device.createBuffer({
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
        { binding: 1, resource: { buffer: counts } },
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.max(
      1,
      Math.min(
        MOST_WORKGROUPS,
        Math.ceil((input.width * input.height) / WORKGROUP),
      ),
    ),
  );
  compute.end();
  encoder.copyBufferToBuffer(counts, 0, read, 0, bytes);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const out = new Uint32Array(read.getMappedRange().slice(0));
  read.unmap();
  read.destroy();
  counts.destroy();
  return out;
}
