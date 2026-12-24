import {
  healPatch,
  SMALLEST,
  SMALLEST_SWEEPS,
  SWEEPS,
} from '../../retouch/membrane';
import { holding } from '../spill-work';
import { BUFFER } from './flags';
import { computePipeline, WORKGROUP } from './pass';
import {
  closePicture,
  floatsOf,
  newPicture,
  type Picture,
  pictureOfFloats,
} from './picture';
import { bitsTexture } from './retouch';

/*
 * Worker only. A copy bent to meet the picture round it on the GPU
 * (`retouch/membrane.ts`'s `healPatch`, its reference): the difference at
 * the hole's edge taken inward as the smoothest surface, solved coarse to
 * fine by the same steps in the same order. A sweep's red pixels read
 * black ones alone, and black red, so every pixel of a color is worked out
 * at once and gives what one after another gives. Every level is kept in
 * one buffer, relaxed where it lies: a third more than the box's pixels.
 */

/** A level's size, and where its pixels begin in the buffer. */
type Level = { width: number; height: number; at: number };

/** The box and each half of the one before it, down to `SMALLEST` a side. */
function levelsOf(width: number, height: number): Level[] {
  const levels: Level[] = [];
  let next = { width, height, at: 0 };
  for (;;) {
    levels.push(next);
    if (next.width <= SMALLEST && next.height <= SMALLEST) return levels;
    next = {
      width: Math.ceil(next.width / 2),
      height: Math.ceil(next.height / 2),
      at: next.at + next.width * next.height,
    };
  }
}

/** Bytes of the buffer a box's levels are solved in. */
export function membraneBytes(width: number, height: number): number {
  const last = levelsOf(width, height).at(-1) as Level;
  return (last.at + last.width * last.height) * 16;
}

/** A level's difference between the picture and the copy (rgb), known where w is 1. */
const WGSL_LEVEL = /* wgsl */ `
struct Level {
  width: i32, height: i32, at: i32,
  // The red pixels (0) or the black ones (1).
  half: i32,
  // The level half its size.
  nextWidth: i32, nextHeight: i32, nextAt: i32, none: i32,
}
@group(0) @binding(0) var<uniform> level: Level;
@group(0) @binding(1) var<storage, read_write> values: array<vec4f>;
`;

const main = (code: string) => /* wgsl */ `
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
${code}
}
`;

const KERNELS = {
  difference: /* wgsl */ `
@group(0) @binding(2) var dest: texture_2d<f32>;
@group(0) @binding(3) var copied: texture_2d<f32>;
@group(0) @binding(4) var hole: texture_2d<u32>;
${main(/* wgsl */ `
  if (p.x >= level.width || p.y >= level.height) { return; }
  let i = level.at + p.y * level.width + p.x;
  if (textureLoad(hole, p, 0).r != 0u) {
    values[i] = vec4f(0.0);
    return;
  }
  values[i] = vec4f(textureLoad(dest, p, 0).rgb - textureLoad(copied, p, 0).rgb, 1.0);`)}`,
  // Each coarse pixel averages its known children.
  coarsen: main(/* wgsl */ `
  if (p.x >= level.nextWidth || p.y >= level.nextHeight) { return; }
  var sum = vec3f(0.0);
  var count = 0.0;
  for (var k = 0; k < 4; k++) {
    let q = p * 2 + vec2i(k & 1, k >> 1u);
    if (q.x >= level.width || q.y >= level.height) { continue; }
    let v = values[level.at + q.y * level.width + q.x];
    if (v.w == 0.0) { continue; }
    sum += v.rgb;
    count += 1.0;
  }
  values[level.nextAt + p.y * level.nextWidth + p.x] =
    select(vec4f(0.0), vec4f(sum / max(count, 1.0), 1.0), count > 0.0);`),
  // The smallest level by sweeping alone, one thread for all of it.
  settle: /* wgsl */ `
@compute @workgroup_size(1)
fn main() {
  let w = level.width;
  let h = level.height;
  var own: array<vec4f, ${SMALLEST ** 2}>;
  for (var i = 0; i < w * h; i++) { own[i] = values[level.at + i]; }
  for (var half = 0; half < ${2 * SMALLEST_SWEEPS}; half++) {
    for (var y = 0; y < h; y++) {
      for (var x = (y + half) & 1; x < w; x += 2) {
        let i = y * w + x;
        if (own[i].w != 0.0) { continue; }
        var sum = vec3f(0.0);
        var count = 0.0;
        if (x > 0) { sum += own[i - 1].rgb; count += 1.0; }
        if (x + 1 < w) { sum += own[i + 1].rgb; count += 1.0; }
        if (y > 0) { sum += own[i - w].rgb; count += 1.0; }
        if (y + 1 < h) { sum += own[i + w].rgb; count += 1.0; }
        if (count > 0.0) { own[i] = vec4f(sum / count, 0.0); }
      }
    }
  }
  for (var i = 0; i < w * h; i++) { values[level.at + i] = own[i]; }
}
`,
  // The unknown pixels from the coarser answer, bilinearly.
  refine: main(/* wgsl */ `
  if (p.x >= level.width || p.y >= level.height) { return; }
  let i = level.at + p.y * level.width + p.x;
  if (values[i].w != 0.0) { return; }
  let last = vec2i(level.nextWidth, level.nextHeight) - 1;
  let f = clamp((vec2f(p) + 0.5) / 2.0 - 0.5, vec2f(0.0), vec2f(last));
  let a = vec2i(floor(f));
  let b = min(a + 1, last);
  let t = f - vec2f(a);
  let above = level.nextAt + a.y * level.nextWidth;
  let below = level.nextAt + b.y * level.nextWidth;
  let top = values[above + a.x].rgb * (1.0 - t.x) + values[above + b.x].rgb * t.x;
  let bottom = values[below + a.x].rgb * (1.0 - t.x) + values[below + b.x].rgb * t.x;
  values[i] = vec4f(top * (1.0 - t.y) + bottom * t.y, 0.0);`),
  // Half a sweep: each unknown pixel of a color the mean of its neighbors.
  relax: main(/* wgsl */ `
  let w = level.width;
  let y = p.y;
  let x = 2 * p.x + ((y + level.half) & 1);
  if (x >= w || y >= level.height) { return; }
  let i = level.at + y * w + x;
  if (values[i].w != 0.0) { return; }
  var sum = vec3f(0.0);
  var count = 0.0;
  if (x > 0) { sum += values[i - 1].rgb; count += 1.0; }
  if (x + 1 < w) { sum += values[i + 1].rgb; count += 1.0; }
  if (y > 0) { sum += values[i - w].rgb; count += 1.0; }
  if (y + 1 < level.height) { sum += values[i + w].rgb; count += 1.0; }
  if (count > 0.0) { values[i] = vec4f(sum / count, 0.0); }`),
  lay: /* wgsl */ `
@group(0) @binding(2) var dest: texture_2d<f32>;
@group(0) @binding(3) var copied: texture_2d<f32>;
@group(0) @binding(4) var hole: texture_2d<u32>;
@group(0) @binding(5) var healed: texture_storage_2d<rgba32float, write>;
${main(/* wgsl */ `
  if (p.x >= level.width || p.y >= level.height) { return; }
  if (textureLoad(hole, p, 0).r == 0u) {
    textureStore(healed, p, textureLoad(dest, p, 0));
    return;
  }
  let c = textureLoad(copied, p, 0);
  let add = values[level.at + p.y * level.width + p.x].rgb;
  textureStore(healed, p, vec4f(c.rgb + add, c.a));`)}`,
};
type KernelName = keyof typeof KERNELS;

/** A uniform's place in its buffer is a multiple of this on any device. */
const STRIDE = 256;

/** One dispatch: a kernel at a level, over `threads`. */
type Step = {
  kernel: KernelName;
  level: number;
  half?: number;
  threads: [number, number];
};

/** The dispatches that solve a box's levels, in order. */
function stepsOf(levels: Level[]): Step[] {
  const steps: Step[] = [];
  const last = levels.length - 1;
  for (let level = 0; level < last; level++) {
    const { width, height } = levels[level + 1];
    steps.push({ kernel: 'coarsen', level, threads: [width, height] });
  }
  steps.push({ kernel: 'settle', level: last, threads: [1, 1] });
  for (let level = last - 1; level >= 0; level--) {
    const { width, height } = levels[level];
    steps.push({ kernel: 'refine', level, threads: [width, height] });
    for (let sweep = 0; sweep < 2 * SWEEPS; sweep++) {
      steps.push({
        kernel: 'relax',
        level,
        half: sweep % 2,
        threads: [Math.ceil(width / 2), height],
      });
    }
  }
  return steps;
}

/** The most pixels one submit works out: a larger box is asked for in parts. */
const MOST_PIXELS = 100e6;

/**
 * Runs `steps` on `values` (every level, `levelsOf`), in as few submits as
 * `most` pixels each allow. `bound`: what the first and last kernels read
 * and write besides, from binding 2 on.
 */
function runSteps(
  device: GPUDevice,
  values: GPUBuffer,
  levels: Level[],
  steps: Step[],
  bound: Partial<Record<KernelName, GPUTexture[]>>,
  most: number,
) {
  const numbers = new Int32Array((levels.length * 2 * STRIDE) / 4);
  levels.forEach(({ width, height, at }, i) => {
    const next = levels[i + 1] ?? { width: 0, height: 0, at: 0 };
    for (const half of [0, 1]) {
      numbers.set(
        [width, height, at, half, next.width, next.height, next.at],
        ((2 * i + half) * STRIDE) / 4,
      );
    }
  });
  const uniforms = device.createBuffer({
    label: 'membrane levels',
    size: numbers.byteLength,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(uniforms, 0, numbers);
  const groups = new Map<string, GPUBindGroup>();
  const groupOf = (kernel: KernelName, place: number) => {
    const key = `${kernel} ${place}`;
    let group = groups.get(key);
    if (!group) {
      const pipeline = pipelineOf(device, kernel);
      group = device.createBindGroup({
        label: `membrane ${kernel}`,
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          {
            binding: 0,
            resource: { buffer: uniforms, offset: place * STRIDE, size: 32 },
          },
          { binding: 1, resource: { buffer: values } },
          ...(bound[kernel] ?? []).map((texture, i) => ({
            binding: 2 + i,
            resource: texture.createView(),
          })),
        ],
      });
      groups.set(key, group);
    }
    return group;
  };
  let encoder: GPUCommandEncoder | null = null;
  let pass: GPUComputePassEncoder | null = null;
  let asked = 0;
  const submit = () => {
    pass?.end();
    if (encoder) device.queue.submit([encoder.finish()]);
    encoder = null;
    pass = null;
    asked = 0;
  };
  try {
    for (const { kernel, level, half = 0, threads } of steps) {
      const pixels = threads[0] * threads[1];
      if (asked && asked + pixels > most) submit();
      encoder ??= device.createCommandEncoder({ label: 'membrane' });
      pass ??= encoder.beginComputePass({ label: 'membrane' });
      pass.setPipeline(pipelineOf(device, kernel));
      pass.setBindGroup(0, groupOf(kernel, 2 * level + half));
      pass.dispatchWorkgroups(
        Math.ceil(threads[0] / WORKGROUP),
        Math.ceil(threads[1] / WORKGROUP),
      );
      asked += pixels;
    }
    submit();
  } finally {
    uniforms.destroy();
  }
}

const pipelineOf = (device: GPUDevice, kernel: KernelName) =>
  computePipeline(
    device,
    `membrane ${kernel}`,
    `${WGSL_LEVEL}${KERNELS[kernel]}`,
  );

/**
 * `copied` where `hole` (nonzero) is, bent to meet `dest` round it, on the
 * GPU: a new picture of the box, `dest` elsewhere. All three are the box's
 * size and stay the caller's. `most`: the pixels a submit may work out.
 */
export function healOnGpu(
  device: GPUDevice,
  dest: Picture,
  copied: Picture,
  hole: GPUTexture,
  most = MOST_PIXELS,
): Picture {
  const { width, height } = dest;
  const levels = levelsOf(width, height);
  const healed = newPicture(device, width, height);
  const values = device.createBuffer({
    label: 'membrane',
    size: membraneBytes(width, height),
    usage: BUFFER.STORAGE,
  });
  const read = [dest.texture, copied.texture, hole];
  const threads: [number, number] = [width, height];
  try {
    runSteps(
      device,
      values,
      levels,
      [
        { kernel: 'difference', level: 0, threads },
        ...stepsOf(levels),
        { kernel: 'lay', level: 0, threads },
      ],
      { difference: read, lay: [...read, healed.texture] },
      most,
    );
    return healed;
  } catch (error) {
    closePicture(device, healed);
    throw error;
  } finally {
    values.destroy();
  }
}

/**
 * Boxes of fewer pixels are bent on the CPU: read off the GPU, worked out
 * and put back before the GPU is through the membrane's passes, which take
 * as long for a small box as for a larger one.
 */
const SMALL = 50_000;

/** What a test may set lower: the most pixels a submit works out, the most bytes a buffer holds. */
export type MembraneLimits = { most?: number; bytes?: number };

/** The most bytes a buffer of `device` that a pass reads holds. */
const bufferLimit = ({ limits }: GPUDevice) =>
  Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);

/**
 * `copied` where `hole` (nonzero, a byte a pixel) is, bent to meet `dest`
 * round it (`healPatch`): a new picture of the box, `dest` elsewhere, the
 * two left to the caller. On the GPU, but for a small box and one whose
 * levels are past what a buffer of this GPU holds (asked before one is
 * made: past it the GPU gives a clear picture, or another's pixels).
 */
export async function healedPicture(
  device: GPUDevice,
  dest: Picture,
  copied: Picture,
  hole: Uint8Array,
  { most, bytes = bufferLimit(device) }: MembraneLimits = {},
): Promise<Picture> {
  const { width, height } = dest;
  const held = membraneBytes(width, height);
  if (width * height < SMALL || held > bytes) {
    const [below, above] = await Promise.all([
      floatsOf(device, dest),
      floatsOf(device, copied),
    ]);
    const { data } = healPatch(
      { width, height, data: below },
      { width, height, data: above },
      hole,
    );
    return pictureOfFloats(device, width, height, data);
  }
  return holding(held, async () => {
    const bits = bitsTexture(device, hole, width, height);
    try {
      return healOnGpu(device, dest, copied, bits, most);
    } finally {
      bits.destroy();
    }
  });
}
