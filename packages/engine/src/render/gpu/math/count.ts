import { isSoftwareDevice } from '../device';
import { BUFFER, MAP_READ } from '../flags';
import type { Picture, PictureBox } from '../picture';

/*
 * Worker only. A pass that counts the picture's pixels into bins (a
 * histogram) and hands the counts back: WGSL for one pixel,
 * `fn count(color: vec4f)`, calling `tally(bin)` for each bin it counts
 * in. `byte_of(v)` is a channel as an 8-bit picture holds it (clipped to
 * 0–1, rounded to the nearest level, as `bitmapOf` rounds), so counts of
 * levels match the 8-bit engine's. A pass may count a part of the
 * picture only (`box`) and read numbers (`values`, f32 fields as a
 * `PixelPass` has them). Each workgroup counts its share in its own memory
 * first, then adds it to the whole once; on the software adapter, where
 * threads that wait for each other cost a third of a second a pass, each
 * adds to the whole as it goes.
 */

export type CountPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /** How many bins, at most 4096. */
  bins: number;
  /** WGSL: helpers and `fn count(color: vec4f)`. */
  code: string;
  /** The `values` fields, all f32, in order. */
  values?: readonly string[];
};

const WORKGROUP = 256;
/** Enough workgroups to fill a GPU; each walks the picture in strides. */
const MOST_WORKGROUPS = 512;

function shaderOf(pass: CountPass, direct: boolean): string {
  const values = pass.values ?? [];
  const uniform = values.length
    ? `struct Values {
${values.map((name) => `  ${name}: f32,`).join('\n')}
}
@group(0) @binding(3) var<uniform> values: Values;`
    : '';
  return /* wgsl */ `
struct Box { x: u32, y: u32, width: u32, height: u32 }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> counts: array<atomic<u32>>;
@group(0) @binding(2) var<uniform> box: Box;
${uniform}
${direct ? '' : `var<workgroup> local: array<atomic<u32>, ${pass.bins}>;`}
fn tally(bin: u32) {
  atomicAdd(&${direct ? 'counts' : 'local'}[bin], 1u);
}
// The nearest 8-bit level, halves up as Math.round (WGSL's round goes to even).
fn byte_of(v: f32) -> u32 {
  return u32(floor(clamp(v, 0.0, 1.0) * 255.0 + 0.5));
}
${pass.code}
@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(local_invocation_index) index: u32,
  @builtin(workgroup_id) group: vec3u,
  @builtin(num_workgroups) groups: vec3u,
) {
  ${values.length ? '_ = values;' : ''}
  let total = box.width * box.height;
  for (var p = group.x * ${WORKGROUP}u + index; p < total; p += groups.x * ${WORKGROUP}u) {
    let at = vec2u(box.x + p % box.width, box.y + p / box.width);
    count(textureLoad(input, at, 0));
  }
${
  direct
    ? ''
    : `  workgroupBarrier();
  for (var bin = index; bin < ${pass.bins}u; bin += ${WORKGROUP}u) {
    let seen = atomicLoad(&local[bin]);
    if (seen > 0u) { atomicAdd(&counts[bin], seen); }
  }`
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
  const code = shaderOf(pass, isSoftwareDevice(device));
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

/**
 * The pass's counts over `input` (or the part of it in `box`, whole pixels
 * inside the picture), one per bin.
 */
export async function runCountPass(
  device: GPUDevice,
  pass: CountPass,
  input: Picture,
  box: PictureBox = { x: 0, y: 0, width: input.width, height: input.height },
  values: Record<string, number> = {},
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
  const bounds = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(
    bounds,
    0,
    new Uint32Array([box.x, box.y, box.width, box.height]),
  );
  const names = pass.values ?? [];
  // A uniform struct of f32 is padded to 16 bytes.
  const numbers = new Float32Array(Math.ceil(names.length / 4) * 4);
  names.forEach((name, i) => {
    numbers[i] = values[name];
  });
  const uniform = numbers.length
    ? device.createBuffer({
        size: numbers.byteLength,
        usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
      })
    : null;
  if (uniform) device.queue.writeBuffer(uniform, 0, numbers);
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
        { binding: 2, resource: { buffer: bounds } },
        ...(uniform ? [{ binding: 3, resource: { buffer: uniform } }] : []),
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.max(
      1,
      Math.min(
        MOST_WORKGROUPS,
        Math.ceil((box.width * box.height) / WORKGROUP),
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
  bounds.destroy();
  uniform?.destroy();
  return out;
}
