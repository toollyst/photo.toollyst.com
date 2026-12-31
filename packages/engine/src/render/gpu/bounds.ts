import { BUFFER, MAP_READ } from './flags';
import type { Picture, PictureBox } from './picture';

/*
 * Worker only. The box around the pixels of a picture a test picks
 * (`render/screen/drawn.ts`'s `drawnBox` on 8 bits: those not fully clear): each
 * workgroup finds its share's box in its own memory, then widens the
 * whole once. A test may also say a pixel only might count (a float too
 * near a threshold to decide on the GPU): those get a box of their own,
 * for the caller to settle. Only those numbers are read off the GPU.
 */

const WORKGROUP = 256;
const MOST_WORKGROUPS = 512;
/** Pixels an invocation takes at least, so a small picture isn't shared among more than it is worth (a GPU in software pays for each one). */
const LEAST_SHARE = 16;

/**
 * A test of each pixel: WGSL `fn test(c: vec4f, at: vec2u) -> u32`, its
 * color `c` at `at`: 0 when it does not count, 1 when it might, 2 when it
 * does. It may read the picture (`input`) and four numbers (`values`).
 */
export type PixelTest = { name: string; code: string };

const shaderOf = ({ code }: PixelTest) => /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
// What counts, then what might: left, top, right + 1, bottom + 1 each;
// right 0 while nothing is found.
@group(0) @binding(1) var<storage, read_write> box: array<atomic<u32>, 8>;
@group(0) @binding(2) var<uniform> values: vec4f;
var<workgroup> local: array<atomic<u32>, 8>;

${code}

@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(local_invocation_index) index: u32,
  @builtin(workgroup_id) group: vec3u,
  @builtin(num_workgroups) groups: vec3u,
) {
  _ = values;
  let size = textureDimensions(input);
  if (index < 2u) {
    atomicStore(&local[index * 4u], size.x);
    atomicStore(&local[index * 4u + 1u], size.y);
    atomicStore(&local[index * 4u + 2u], 0u);
    atomicStore(&local[index * 4u + 3u], 0u);
  }
  workgroupBarrier();
  var left = vec2u(size.x);
  var top = vec2u(size.y);
  var right = vec2u(0u);
  var bottom = vec2u(0u);
  let total = size.x * size.y;
  for (var p = group.x * ${WORKGROUP}u + index; p < total; p += groups.x * ${WORKGROUP}u) {
    let x = p % size.x;
    let y = p / size.x;
    let k = test(textureLoad(input, vec2u(x, y), 0), vec2u(x, y));
    if (k == 0u) { continue; }
    // 0: counts, 1: might.
    let which = select(1u, 0u, k == 2u);
    left[which] = min(left[which], x);
    top[which] = min(top[which], y);
    right[which] = max(right[which], x + 1u);
    bottom[which] = max(bottom[which], y + 1u);
  }
  for (var which = 0u; which < 2u; which++) {
    if (right[which] > 0u) {
      atomicMin(&local[which * 4u], left[which]);
      atomicMin(&local[which * 4u + 1u], top[which]);
      atomicMax(&local[which * 4u + 2u], right[which]);
      atomicMax(&local[which * 4u + 3u], bottom[which]);
    }
  }
  workgroupBarrier();
  if (index < 2u && atomicLoad(&local[index * 4u + 2u]) > 0u) {
    atomicMin(&box[index * 4u], atomicLoad(&local[index * 4u]));
    atomicMin(&box[index * 4u + 1u], atomicLoad(&local[index * 4u + 1u]));
    atomicMax(&box[index * 4u + 2u], atomicLoad(&local[index * 4u + 2u]));
    atomicMax(&box[index * 4u + 3u], atomicLoad(&local[index * 4u + 3u]));
  }
}
`;

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, test: PixelTest): GPUComputePipeline {
  let made = pipelines.get(device);
  if (!made) {
    made = new Map();
    pipelines.set(device, made);
  }
  const code = shaderOf(test);
  let pipeline = made.get(code);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: test.name,
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: test.name, code }),
        entryPoint: 'main',
      },
    });
    made.set(code, pipeline);
  }
  return pipeline;
}

const boxOf = (
  left: number,
  top: number,
  right: number,
  bottom: number,
): PictureBox | null =>
  right === 0
    ? null
    : { x: left, y: top, width: right - left, height: bottom - top };

/**
 * The boxes around the pixels of `picture` that `test` counts (`sure`)
 * and that it says might count (`maybe`); null where there are none.
 * `values` are the test's four numbers.
 */
export async function testedBoxesOf(
  device: GPUDevice,
  picture: Picture,
  test: PixelTest,
  values: readonly number[] = [],
): Promise<{ sure: PictureBox | null; maybe: PictureBox | null }> {
  const { width, height } = picture;
  const box = device.createBuffer({
    size: 32,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(
    box,
    0,
    new Uint32Array([width, height, 0, 0, width, height, 0, 0]),
  );
  const numbers = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(
    numbers,
    0,
    new Float32Array([0, 1, 2, 3].map((i) => values[i] ?? 0)),
  );
  const read = device.createBuffer({
    size: 32,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const pipeline = pipelineOf(device, test);
  const encoder = device.createCommandEncoder({ label: test.name });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: { buffer: box } },
        { binding: 2, resource: { buffer: numbers } },
      ],
    }),
  );
  pass.dispatchWorkgroups(
    Math.max(
      1,
      Math.min(
        MOST_WORKGROUPS,
        Math.ceil((width * height) / (WORKGROUP * LEAST_SHARE)),
      ),
    ),
  );
  pass.end();
  encoder.copyBufferToBuffer(box, 0, read, 0, 32);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const found = new Uint32Array(read.getMappedRange().slice(0));
  read.unmap();
  read.destroy();
  box.destroy();
  numbers.destroy();
  return {
    sure: boxOf(found[0], found[1], found[2], found[3]),
    maybe: boxOf(found[4], found[5], found[6], found[7]),
  };
}

const DRAWN: PixelTest = {
  name: 'drawn box',
  code: /* wgsl */ `
fn test(c: vec4f, at: vec2u) -> u32 {
  return select(0u, 2u, c.a > values.x);
}
`,
};

/**
 * The box around what is drawn on `picture` (alpha above `above`, 0 by
 * default); null when nothing is.
 */
export async function drawnBoxOf(
  device: GPUDevice,
  picture: Picture,
  above = 0,
): Promise<PictureBox | null> {
  return (await testedBoxesOf(device, picture, DRAWN, [above])).sure;
}

const SEE_THROUGH: PixelTest = {
  name: 'see-through box',
  code: /* wgsl */ `
fn test(c: vec4f, at: vec2u) -> u32 {
  return select(0u, 2u, !(c.a >= 1.0));
}
`,
};

/** Whether every pixel of `picture` is fully opaque (alpha 1 or more). */
export async function isOpaque(
  device: GPUDevice,
  picture: Picture,
): Promise<boolean> {
  return !(await testedBoxesOf(device, picture, SEE_THROUGH)).sure;
}
