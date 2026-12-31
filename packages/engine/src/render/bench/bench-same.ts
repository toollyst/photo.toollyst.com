import { BUFFER, MAP_READ } from '../gpu/flags';
import { computePipeline } from '../gpu/pass';
import type { Picture } from '../gpu/picture';

/*
 * Worker only. Whether a layer changed anything (`bench-performance.ts`):
 * one that draws over its input gives a new picture even when it drew
 * nothing, so its pixels are looked at, on the GPU.
 */

const CODE = /* wgsl */ `
@group(0) @binding(0) var before: texture_2d<f32>;
@group(0) @binding(1) var after: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> changed: atomic<u32>;
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(before);
  if (id.x >= size.x || id.y >= size.y) { return; }
  if (any(textureLoad(before, id.xy, 0) != textureLoad(after, id.xy, 0))) {
    atomicStore(&changed, 1u);
  }
}
`;

/** Whether `after` is `before`: its size, and every float of every pixel. */
export async function samePictures(
  device: GPUDevice,
  before: Picture,
  after: Picture,
): Promise<boolean> {
  if (after === before) return true;
  const { width, height } = before;
  if (after.width !== width || after.height !== height) return false;
  const changed = device.createBuffer({
    size: 4,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
  });
  const read = device.createBuffer({
    size: 4,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const pipeline = computePipeline(device, 'same pictures', CODE);
  const encoder = device.createCommandEncoder({ label: 'same pictures' });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: before.texture.createView() },
        { binding: 1, resource: after.texture.createView() },
        { binding: 2, resource: { buffer: changed } },
      ],
    }),
  );
  pass.dispatchWorkgroups(Math.ceil(width / 16), Math.ceil(height / 16));
  pass.end();
  encoder.copyBufferToBuffer(changed, 0, read, 0, 4);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const [any] = new Uint32Array(read.getMappedRange());
  read.destroy();
  changed.destroy();
  return any === 0;
}
