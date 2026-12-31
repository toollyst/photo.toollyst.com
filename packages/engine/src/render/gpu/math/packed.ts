import { rowBands } from '../../../core/pixels/picture-tiles';
import { BUFFER, MAP_READ } from '../flags';
import { computePipeline } from '../pass';
import type { Picture, PictureBox } from '../picture';

/*
 * Worker only. A little of each pixel of a picture, worked out on the GPU
 * and read back packed: a bit where a mask is drawn, its alpha alone, what
 * a pixel could be. Only those bits come off the GPU, a band of rows at a
 * time as a buffer may hold them.
 */

export type PackedPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** Pixels of a row a 32-bit word holds (1, 2, 4, 8, 16 or 32), the first in its lowest bits. */
  each: number;
  /**
   * WGSL: helpers and `fn packed(c: vec4f, at: vec2u) -> u32`, a pixel's
   * bits (no more than its share of a word) by its color and place. It may
   * read four numbers (`values`).
   */
  code: string;
};

const shaderOf = ({ each, code }: PackedPass) => /* wgsl */ `
struct Band { x: u32, y: u32, width: u32, words: u32, rows: u32 }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<u32>;
@group(0) @binding(2) var<uniform> band: Band;
@group(0) @binding(3) var<uniform> values: vec4f;

${code}

// A word a thread.
@compute @workgroup_size(64, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  _ = values;
  if (id.x >= band.words || id.y >= band.rows) { return; }
  var word = 0u;
  for (var i = 0u; i < ${each}u; i++) {
    let x = id.x * ${each}u + i;
    if (x >= band.width) { break; }
    let at = vec2u(band.x + x, band.y + id.y);
    word |= packed(textureLoad(input, at, 0), at) << (i * ${32 / each}u);
  }
  out[id.y * band.words + id.x] = word;
}
`;

/**
 * The pass's bits over `box` of `picture`, a row of whole words after a
 * row; `values` are its four numbers.
 */
export async function packedIn(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox,
  pass: PackedPass,
  values: readonly number[] = [],
): Promise<{ words: Uint32Array; stride: number }> {
  const pipeline = computePipeline(device, pass.name, shaderOf(pass));
  const stride = Math.ceil(box.width / pass.each);
  const most = Math.min(
    device.limits.maxStorageBufferBindingSize,
    device.limits.maxBufferSize,
  );
  const given = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(
    given,
    0,
    Float32Array.from({ length: 4 }, (_, i) => values[i] ?? 0),
  );
  const made: GPUBuffer[] = [given];
  const encoder = device.createCommandEncoder({ label: pass.name });
  const bands = rowBands(box.height, stride * 4, most).map(({ y, rows }) => {
    const size = stride * 4 * rows;
    const out = device.createBuffer({
      size,
      usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
    });
    const read = device.createBuffer({
      size,
      usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
    });
    const numbers = device.createBuffer({
      size: 32,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(
      numbers,
      0,
      Uint32Array.of(box.x, box.y + y, box.width, stride, rows, 0, 0, 0),
    );
    const compute = encoder.beginComputePass();
    compute.setPipeline(pipeline);
    compute.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: picture.texture.createView() },
          { binding: 1, resource: { buffer: out } },
          { binding: 2, resource: { buffer: numbers } },
          { binding: 3, resource: { buffer: given } },
        ],
      }),
    );
    compute.dispatchWorkgroups(Math.ceil(stride / 64), Math.ceil(rows / 4));
    compute.end();
    encoder.copyBufferToBuffer(out, 0, read, 0, size);
    made.push(out, numbers);
    return { y, read };
  });
  device.queue.submit([encoder.finish()]);
  const words = new Uint32Array(stride * box.height);
  try {
    await Promise.all(bands.map(({ read }) => read.mapAsync(MAP_READ)));
    for (const { y, read } of bands) {
      words.set(new Uint32Array(read.getMappedRange()), y * stride);
      read.unmap();
    }
  } finally {
    for (const { read } of bands) read.destroy();
    for (const buffer of made) buffer.destroy();
  }
  return { words, stride };
}
