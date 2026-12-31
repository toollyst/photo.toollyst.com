import { BUFFER, MAP_READ } from '../flags';
import { computePipeline } from '../pass';
import type { Picture, PictureBox } from '../picture';

/*
 * Worker only. The pixels a pass could not decide in floats, for the CPU
 * to decide as its own function does: a pass marks one by a negative
 * red (or a test of its own picks them), and this lists each such pixel's
 * place and values, up to `most`. For a decision the GPU can't work out to
 * the bit (a V8 `Math.hypot`), where floats decide all but a few pixels.
 */

/**
 * Which pixels are listed: WGSL `fn doubtful(c: vec4f, at: vec2u) -> bool`,
 * a pixel's color `c` at `at`. It may read four numbers (`values`).
 */
export type DoubtTest = { name: string; code: string };

const NEGATIVE: DoubtTest = {
  name: 'doubts',
  code: 'fn doubtful(c: vec4f, at: vec2u) -> bool { return c.r < 0.0; }',
};

const shaderOf = ({ code }: DoubtTest) => /* wgsl */ `
struct Found { count: atomic<u32>, most: u32, items: array<vec4f> }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> found: Found;
struct Given { corner: vec2u, size: vec2u, values: vec4f }
@group(0) @binding(2) var<uniform> given: Given;
var<private> values: vec4f;

${code}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= given.size.x || id.y >= given.size.y) { return; }
  values = given.values;
  let p = given.corner + id.xy;
  let v = textureLoad(input, p, 0);
  if (!doubtful(v, p)) { return; }
  let at = atomicAdd(&found.count, 1u);
  if (at < found.most) {
    found.items[at * 2u] = vec4f(f32(p.x), f32(p.y), 0.0, 0.0);
    found.items[at * 2u + 1u] = v;
  }
}
`;

/** A pixel left to the CPU: its place and its four values. */
export interface Doubt {
  x: number;
  y: number;
  values: [number, number, number, number];
}

/**
 * The pixels of `picture` whose red is negative, or that `test` picks by
 * its four `values`, in `box` (all of it by default), in no order; null if
 * there are more than `most`.
 */
export async function doubtsOf(
  device: GPUDevice,
  picture: Picture,
  most: number,
  test: DoubtTest = NEGATIVE,
  values: readonly number[] = [],
  box: PictureBox = {
    x: 0,
    y: 0,
    width: picture.width,
    height: picture.height,
  },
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
  const given = device.createBuffer({
    size: 32,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  const numbers = new ArrayBuffer(32);
  new Uint32Array(numbers, 0, 4).set([box.x, box.y, box.width, box.height]);
  new Float32Array(numbers, 16, 4).set(values);
  device.queue.writeBuffer(given, 0, numbers);
  const pipeline = computePipeline(device, test.name, shaderOf(test));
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
        { binding: 2, resource: { buffer: given } },
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.ceil(box.width / 16),
    Math.ceil(box.height / 16),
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
  given.destroy();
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
