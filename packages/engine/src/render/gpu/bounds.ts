import { BUFFER, MAP_READ } from './flags';
import type { Picture, PictureBox } from './picture';

/*
 * Worker only. The box around every pixel of a picture that is not fully
 * clear (`render/drawn.ts`'s `drawnBox` on 8 bits): each workgroup finds
 * its share's box in its own memory, then widens the whole once.
 */

const WORKGROUP = 256;
const MOST_WORKGROUPS = 512;

const WGSL = /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
// Left, top, right + 1, bottom + 1; right 0 while nothing is found.
@group(0) @binding(1) var<storage, read_write> box: array<atomic<u32>, 4>;
// x: the alpha a pixel must be over to count.
@group(0) @binding(2) var<uniform> above: vec4f;
var<workgroup> local: array<atomic<u32>, 4>;

@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(local_invocation_index) index: u32,
  @builtin(workgroup_id) group: vec3u,
  @builtin(num_workgroups) groups: vec3u,
) {
  let size = textureDimensions(input);
  if (index == 0u) {
    atomicStore(&local[0], size.x);
    atomicStore(&local[1], size.y);
    atomicStore(&local[2], 0u);
    atomicStore(&local[3], 0u);
  }
  workgroupBarrier();
  var left = size.x;
  var top = size.y;
  var right = 0u;
  var bottom = 0u;
  let total = size.x * size.y;
  for (var p = group.x * ${WORKGROUP}u + index; p < total; p += groups.x * ${WORKGROUP}u) {
    let x = p % size.x;
    let y = p / size.x;
    if (textureLoad(input, vec2u(x, y), 0).a > above.x) {
      left = min(left, x);
      top = min(top, y);
      right = max(right, x + 1u);
      bottom = max(bottom, y + 1u);
    }
  }
  if (right > 0u) {
    atomicMin(&local[0], left);
    atomicMin(&local[1], top);
    atomicMax(&local[2], right);
    atomicMax(&local[3], bottom);
  }
  workgroupBarrier();
  if (index == 0u && atomicLoad(&local[2]) > 0u) {
    atomicMin(&box[0], atomicLoad(&local[0]));
    atomicMin(&box[1], atomicLoad(&local[1]));
    atomicMax(&box[2], atomicLoad(&local[2]));
    atomicMax(&box[3], atomicLoad(&local[3]));
  }
}
`;

const pipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

function pipelineOf(device: GPUDevice): GPUComputePipeline {
  let pipeline = pipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'drawn box',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'drawn box', code: WGSL }),
        entryPoint: 'main',
      },
    });
    pipelines.set(device, pipeline);
  }
  return pipeline;
}

/**
 * The box around what is drawn on `picture` (alpha above `above`, 0 by
 * default); null when nothing is.
 */
export async function drawnBoxOf(
  device: GPUDevice,
  picture: Picture,
  above = 0,
): Promise<PictureBox | null> {
  const box = device.createBuffer({
    size: 16,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(
    box,
    0,
    new Uint32Array([picture.width, picture.height, 0, 0]),
  );
  const threshold = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(threshold, 0, new Float32Array([above, 0, 0, 0]));
  const read = device.createBuffer({
    size: 16,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const pipeline = pipelineOf(device);
  const encoder = device.createCommandEncoder({ label: 'drawn box' });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: { buffer: box } },
        { binding: 2, resource: { buffer: threshold } },
      ],
    }),
  );
  pass.dispatchWorkgroups(
    Math.max(
      1,
      Math.min(
        MOST_WORKGROUPS,
        Math.ceil((picture.width * picture.height) / WORKGROUP),
      ),
    ),
  );
  pass.end();
  encoder.copyBufferToBuffer(box, 0, read, 0, 16);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const [left, top, right, bottom] = new Uint32Array(
    read.getMappedRange().slice(0),
  );
  read.unmap();
  read.destroy();
  box.destroy();
  threshold.destroy();
  if (right === 0) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}
