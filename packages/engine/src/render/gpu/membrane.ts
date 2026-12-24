import {
  healPatch,
  SMALLEST,
  SMALLEST_SWEEPS,
  SWEEPS,
} from '../../retouch/membrane';
import { holdWorking } from '../memory-budget';
import { holding } from '../spill-work';
import { isSoftwareDevice } from './device';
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
 * one buffer, a third more than the box's pixels, and relaxed where it
 * lies: its red pixels in the buffer's first half, the black in the second,
 * so a sweep writes no memory between those it reads (side by side they
 * take a Mac's GPU a third longer: docs/build/items/E-21.md).
 */

/** A level's size, and where its pixels begin in each half of the buffer. */
type Level = { width: number; height: number; at: number };

/** Pixels of a color in a row, at the most: every other one. */
const rowOf = (width: number) => Math.ceil(width / 2);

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
      at: next.at + rowOf(next.width) * next.height,
    };
  }
}

/** Pixels in each half of the buffer. */
function halfOf(levels: Level[]): number {
  const { width, height, at } = levels[levels.length - 1];
  return at + rowOf(width) * height;
}

/** Bytes of the buffer a box's levels are solved in. */
export const membraneBytes = (width: number, height: number) =>
  2 * halfOf(levelsOf(width, height)) * 16;

/** A level's difference between the picture and the copy (rgb), known where w is 1. */
const WGSL_LEVEL = /* wgsl */ `
struct Level {
  width: i32, height: i32, at: i32,
  // The red pixels (0) or the black ones (1).
  half: i32,
  // The level half its size.
  nextWidth: i32, nextHeight: i32, nextAt: i32,
  // How far the black pixels are behind the red.
  blacks: i32,
}
@group(0) @binding(0) var<uniform> level: Level;
@group(0) @binding(1) var<storage, read_write> values: array<vec4f>;
// Where a pixel of the level at "at", "width" wide, is kept.
fn place_of(at: i32, width: i32, p: vec2i) -> i32 {
  return at + p.y * ((width + 1) >> 1u) + (p.x >> 1u) + ((p.x + p.y) & 1) * level.blacks;
}
fn own_place(p: vec2i) -> i32 { return place_of(level.at, level.width, p); }
fn next_place(p: vec2i) -> i32 { return place_of(level.nextAt, level.nextWidth, p); }
`;

const main = (code: string) => /* wgsl */ `
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
${code}
}
`;

const PICTURES = /* wgsl */ `
@group(0) @binding(2) var dest: texture_2d<f32>;
@group(0) @binding(3) var copied: texture_2d<f32>;
@group(0) @binding(4) var hole: texture_2d<u32>;
`;

const KERNELS = {
  difference: `${PICTURES}${main(/* wgsl */ `
  if (p.x >= level.width || p.y >= level.height) { return; }
  var value = vec4f(0.0);
  if (textureLoad(hole, p, 0).r == 0u) {
    value = vec4f(textureLoad(dest, p, 0).rgb - textureLoad(copied, p, 0).rgb, 1.0);
  }
  values[own_place(p)] = value;`)}`,
  // Each coarse pixel averages its known children.
  coarsen: main(/* wgsl */ `
  if (p.x >= level.nextWidth || p.y >= level.nextHeight) { return; }
  var sum = vec3f(0.0);
  var count = 0.0;
  for (var k = 0; k < 4; k++) {
    let q = p * 2 + vec2i(k & 1, k >> 1u);
    if (q.x >= level.width || q.y >= level.height) { continue; }
    let v = values[own_place(q)];
    if (v.w == 0.0) { continue; }
    sum += v.rgb;
    count += 1.0;
  }
  values[next_place(p)] = select(vec4f(0.0), vec4f(sum / max(count, 1.0), 1.0), count > 0.0);`),
  // The smallest level by sweeping alone, one thread for all of it.
  settle: /* wgsl */ `
@compute @workgroup_size(1)
fn main() {
  let w = level.width;
  let h = level.height;
  var own: array<vec4f, ${SMALLEST ** 2}>;
  for (var i = 0; i < w * h; i++) { own[i] = values[own_place(vec2i(i % w, i / w))]; }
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
  for (var i = 0; i < w * h; i++) { values[own_place(vec2i(i % w, i / w))] = own[i]; }
}
`,
  // The unknown pixels from the coarser answer, bilinearly.
  refine: main(/* wgsl */ `
  if (p.x >= level.width || p.y >= level.height) { return; }
  let i = own_place(p);
  if (values[i].w != 0.0) { return; }
  let last = vec2i(level.nextWidth, level.nextHeight) - 1;
  let f = clamp((vec2f(p) + 0.5) / 2.0 - 0.5, vec2f(0.0), vec2f(last));
  let a = vec2i(floor(f));
  let b = min(a + 1, last);
  let t = f - vec2f(a);
  let top = values[next_place(a)].rgb * (1.0 - t.x)
    + values[next_place(vec2i(b.x, a.y))].rgb * t.x;
  let bottom = values[next_place(vec2i(a.x, b.y))].rgb * (1.0 - t.x)
    + values[next_place(b)].rgb * t.x;
  values[i] = vec4f(top * (1.0 - t.y) + bottom * t.y, 0.0);`),
  // Half a sweep: each unknown pixel of a color the mean of its neighbors,
  // all of the other: beside it in its own row, and above and below.
  relax: main(/* wgsl */ `
  let odd = (p.y + level.half) & 1;
  let x = 2 * p.x + odd;
  if (x >= level.width || p.y >= level.height) { return; }
  let row = (level.width + 1) >> 1u;
  let at = level.at + p.y * row + p.x;
  let i = at + level.half * level.blacks;
  if (values[i].w != 0.0) { return; }
  let other = at + (1 - level.half) * level.blacks;
  var sum = vec3f(0.0);
  var count = 0.0;
  if (x > 0) { sum += values[other + odd - 1].rgb; count += 1.0; }
  if (x + 1 < level.width) { sum += values[other + odd].rgb; count += 1.0; }
  if (p.y > 0) { sum += values[other - row].rgb; count += 1.0; }
  if (p.y + 1 < level.height) { sum += values[other + row].rgb; count += 1.0; }
  if (count > 0.0) { values[i] = vec4f(sum / count, 0.0); }`),
  lay: /* wgsl */ `
${PICTURES}
@group(0) @binding(5) var healed: texture_storage_2d<rgba32float, write>;
${main(/* wgsl */ `
  if (p.x >= level.width || p.y >= level.height) { return; }
  if (textureLoad(hole, p, 0).r == 0u) {
    textureStore(healed, p, textureLoad(dest, p, 0));
    return;
  }
  let c = textureLoad(copied, p, 0);
  let add = values[own_place(p)].rgb;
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
        threads: [rowOf(width), height],
      });
    }
  }
  return steps;
}

/**
 * The most pixels one submit works out, about 30 ms of a small GPU's time:
 * a larger box is asked for in parts, so whatever else is drawn does not
 * wait for all of it. It takes no longer for that.
 */
const MOST_PIXELS = 25e6;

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
  const blacks = halfOf(levels);
  levels.forEach(({ width, height, at }, i) => {
    const next = levels[i + 1] ?? { width: 0, height: 0, at: 0 };
    for (const half of [0, 1]) {
      numbers.set(
        [width, height, at, half, next.width, next.height, next.at, blacks],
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
  // Each kernel at a level and half, set up once: a level is swept many times.
  type Ready = { pipeline: GPUComputePipeline; group: GPUBindGroup };
  const ready = new Map<string, Ready>();
  const readyOf = (kernel: KernelName, place: number): Ready => {
    const key = `${kernel} ${place}`;
    let made = ready.get(key);
    if (!made) {
      const pipeline = computePipeline(
        device,
        `membrane ${kernel}`,
        `${WGSL_LEVEL}${KERNELS[kernel]}`,
      );
      const group = device.createBindGroup({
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
      made = { pipeline, group };
      ready.set(key, made);
    }
    return made;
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
      const { pipeline, group } = readyOf(kernel, 2 * level + half);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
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
 * Without a GPU, boxes of fewer pixels are bent on the CPU: the software
 * adapter takes some ms to begin each of the membrane's many passes. A GPU
 * is through a spot's before its pixels are read off it.
 */
const SMALL = 100_000;

/** A buffer the cache is given a turn to make room for first (`holding`); a stroke's is not worth waiting. */
const LARGE = 32 * 1024 * 1024;

/** What a test may set lower: the most pixels a submit works out, the most bytes a buffer holds. */
export type MembraneLimits = { most?: number; bytes?: number };

/** The most bytes a buffer of `device` that a pass reads holds. */
const bufferLimit = ({ limits }: GPUDevice) =>
  Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);

/**
 * `copied` where `hole` (nonzero, a byte a pixel) is, bent to meet `dest`
 * round it (`healPatch`): a new picture of the box, `dest` elsewhere, the
 * two left to the caller. On the GPU, but for one whose levels are past
 * what a buffer of this GPU holds (asked before one is made: past it the
 * GPU gives a clear picture, or another's pixels), and a small one where
 * there is none.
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
  const small = isSoftwareDevice(device) && width * height < SMALL;
  if (small || held > bytes) {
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
  const solved = () => {
    const bits = bitsTexture(device, hole, width, height);
    try {
      return healOnGpu(device, dest, copied, bits, most);
    } finally {
      bits.destroy();
    }
  };
  if (held >= LARGE) return holding(held, async () => solved());
  holdWorking(held);
  try {
    return solved();
  } finally {
    holdWorking(-held);
  }
}
