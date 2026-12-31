import { BUFFER, MAP_READ } from '../flags';
import type { Picture } from '../picture';

/*
 * Worker only. The pixels a pass could not decide in floats, for the CPU
 * to decide as its own function does: a pass marks one by a negative
 * red, and this lists each such pixel's place and values, up to `most`.
 * For a decision the GPU can't work out to the bit (a V8 `Math.hypot`),
 * where floats decide all but a few pixels.
 */

const WGSL = /* wgsl */ `
struct Found { count: atomic<u32>, most: u32, items: array<vec4f> }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> found: Found;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(input);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let v = textureLoad(input, id.xy, 0);
  if (!(v.r < 0.0)) { return; }
  let at = atomicAdd(&found.count, 1u);
  if (at < found.most) {
    found.items[at * 2u] = vec4f(f32(id.x), f32(id.y), 0.0, 0.0);
    found.items[at * 2u + 1u] = v;
  }
}
`;

const pipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

function pipelineOf(device: GPUDevice): GPUComputePipeline {
  let pipeline = pipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'doubts',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'doubts', code: WGSL }),
        entryPoint: 'main',
      },
    });
    pipelines.set(device, pipeline);
  }
  return pipeline;
}

/** A pixel left to the CPU: its place and its four values. */
export interface Doubt {
  x: number;
  y: number;
  values: [number, number, number, number];
}

/**
 * The pixels of `picture` whose red is negative, in no order; null if
 * there are more than `most`.
 */
export async function doubtsOf(
  device: GPUDevice,
  picture: Picture,
  most: number,
): Promise<Doubt[] | null> {
  // 16 bytes ahead of the items (count, most, padding), 32 an item.
  const bytes = 16 + most * 32;
  const found = device.createBuffer({
    size: bytes,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(found, 0, new Uint32Array([0, most, 0, 0]));
  const read = device.createBuffer({
    size: bytes,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const pipeline = pipelineOf(device);
  const encoder = device.createCommandEncoder({ label: 'doubts' });
  const compute = encoder.beginComputePass();
  compute.setPipeline(pipeline);
  compute.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: { buffer: found } },
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.ceil(picture.width / 16),
    Math.ceil(picture.height / 16),
  );
  compute.end();
  encoder.copyBufferToBuffer(found, 0, read, 0, bytes);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const range = read.getMappedRange();
  const count = new Uint32Array(range, 0, 1)[0];
  const items = new Float32Array(
    range.slice(16, 16 + Math.min(count, most) * 32),
  );
  read.unmap();
  read.destroy();
  found.destroy();
  if (count > most) return null;
  const doubts: Doubt[] = [];
  for (let i = 0; i < count; i++) {
    const o = i * 8;
    doubts.push({
      x: items[o],
      y: items[o + 1],
      values: [items[o + 4], items[o + 5], items[o + 6], items[o + 7]],
    });
  }
  return doubts;
}
