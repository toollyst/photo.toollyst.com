import { BUFFER, MAP_READ } from './flags';
import { computePipeline } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. A few of a picture's pixels read off the GPU, the very
 * floats it holds: gathered there first, where a box with all of them is
 * most of a large photo (spot healing compares thousands of pixels here
 * and there).
 */

const THREADS = 64;

const GATHER = /* wgsl */ `
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> pixels: array<u32>;
@group(0) @binding(2) var<storage, read> places: array<vec2i>;
@group(0) @binding(3) var<storage, read_write> gathered: array<vec4f>;

@compute @workgroup_size(${THREADS})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let each = arrayLength(&pixels);
  let at = id.y * each + id.x;
  if (id.x >= each || at >= arrayLength(&gathered)) { return; }
  let width = textureDimensions(picture).x;
  let pixel = vec2u(pixels[id.x] % width, pixels[id.x] / width);
  gathered[at] = textureLoad(picture, vec2u(vec2i(pixel) + places[id.y]), 0);
}
`;

/**
 * RGBA floats of `pixels` (by number, row by row) moved by each of
 * `places`, a place after the other: the first `count` of them. Every one
 * read lies in the picture.
 */
export async function gatheredFloats(
  device: GPUDevice,
  picture: Picture,
  pixels: Int32Array,
  places: readonly { dx: number; dy: number }[],
  count: number,
): Promise<Float32Array> {
  const buffers: GPUBuffer[] = [];
  const buffer = (size: number, usage: number) => {
    const made = device.createBuffer({ size, usage });
    buffers.push(made);
    return made;
  };
  const given = (numbers: Int32Array) => {
    const up = buffer(numbers.byteLength, BUFFER.STORAGE | BUFFER.COPY_DST);
    device.queue.writeBuffer(up, 0, numbers);
    return up;
  };
  try {
    const size = count * 16;
    const gathered = buffer(size, BUFFER.STORAGE | BUFFER.COPY_SRC);
    const read = buffer(size, BUFFER.COPY_DST | BUFFER.MAP_READ);
    const moves = Int32Array.from(places.flatMap(({ dx, dy }) => [dx, dy]));
    const pipeline = computePipeline(device, 'gather pixels', GATHER);
    const encoder = device.createCommandEncoder({ label: 'gather pixels' });
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: picture.texture.createView() },
          { binding: 1, resource: { buffer: given(pixels) } },
          { binding: 2, resource: { buffer: given(moves) } },
          { binding: 3, resource: { buffer: gathered } },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(pixels.length / THREADS), places.length);
    pass.end();
    encoder.copyBufferToBuffer(gathered, 0, read, 0, size);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(MAP_READ);
    return new Float32Array(read.getMappedRange()).slice();
  } finally {
    for (const made of buffers) made.destroy();
  }
}
