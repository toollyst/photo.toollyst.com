// biome-ignore-all lint: a timing page, gone once its values are read
/*
 * E-21's questions for a Mac's GPU (docs/build/items/E-21.md, 할 것 1): how
 * long a sweep of the membrane's finest level takes in one buffer or in two,
 * how much may be asked in one submit, up to what box the CPU's membrane is
 * faster, and where a patch's and a move's time goes as they are today.
 * Bundled and run by `run.mjs`.
 */
import { watchSubmits } from '../../packages/engine/src/render/bench-submits';
import { gpuDevice } from '../../packages/engine/src/render/gpu/device';
import {
  gpuMaskOf,
  maskAlphaOf,
} from '../../packages/engine/src/render/gpu/mask';
import { computePipeline } from '../../packages/engine/src/render/gpu/pass';
import {
  closePicture,
  floatsOf,
  newPicture,
  pictureOfFloats,
  pictureOfLevels,
} from '../../packages/engine/src/render/gpu/picture';
import {
  brushOfAlpha,
  GpuRetouch,
} from '../../packages/engine/src/render/gpu/retouch';
import { healPatch } from '../../packages/engine/src/retouch/membrane';
import {
  cropOf,
  filledBox,
  landedBox,
  patchPlan,
} from '../../packages/engine/src/retouch/patch-area';
import { inpaint } from '../../packages/engine/src/retouch/patch-match';
import {
  healOnGpu,
  levelsOf,
  membraneBytes,
  runSteps,
  stepsOf,
} from './membrane';

const now = () => performance.now();
const r1 = (v: number) => Math.round(v * 10) / 10;
const mid = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
const said = (v: number[]) =>
  `${r1(mid(v))} (${r1(Math.min(...v))}-${r1(Math.max(...v))})`;
const STORAGE = 0x80 | 0x4 | 0x8;

/** Half a sweep on one buffer, or on two (red, black), over workgroups of a shape. */
const relaxOf = (two: boolean, [gx, gy]: number[]) => {
  const own = two ? 'own[p.y * u.stride + p.x]' : 'own[y * u.width + x]';
  const at = (x: string, y: string) =>
    two
      ? `other[(${y}) * u.stride + ((${x}) >> 1u)]`
      : `own[(${y}) * u.width + ${x}]`;
  return /* wgsl */ `
struct U { width: i32, height: i32, half: i32, stride: i32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> own: array<vec4f>;
${two ? '@group(0) @binding(2) var<storage, read> other: array<vec4f>;' : ''}
@compute @workgroup_size(${gx}, ${gy})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let y = p.y;
  let x = 2 * p.x + ((y + u.half) & 1);
  if (x >= u.width || y >= u.height) { return; }
  if (${own}.w != 0.0) { return; }
  var sum = vec3f(0.0);
  var count = 0.0;
  if (x > 0) { sum += ${at('x - 1', 'y')}.rgb; count += 1.0; }
  if (x + 1 < u.width) { sum += ${at('x + 1', 'y')}.rgb; count += 1.0; }
  if (y > 0) { sum += ${at('x', 'y - 1')}.rgb; count += 1.0; }
  if (y + 1 < u.height) { sum += ${at('x', 'y + 1')}.rgb; count += 1.0; }
  if (count > 0.0) { ${own} = vec4f(sum / count, 0.0); }
}`;
};

const WAYS: Record<string, [boolean, number[]]> = {
  'one 16x16': [false, [16, 16]],
  'two 16x16': [true, [16, 16]],
  'one 8x8': [false, [8, 8]],
  'two 8x8': [true, [8, 8]],
  'one 64x1': [false, [64, 1]],
  'two 64x1': [true, [64, 1]],
  'one 32x4': [false, [32, 4]],
};

/** A red and a black pass over the finest level: ms, eight of them a submit, by turns. */
async function finest(width: number, height: number, turns = 3) {
  const device = await gpuDevice();
  const stride = Math.ceil(width / 2);
  const out: Record<string, number[]> = {};
  for (let turn = 0; turn < turns; turn++) {
    for (const [name, [two, shape]] of Object.entries(WAYS)) {
      const size = two ? stride * height * 16 : width * height * 16;
      const buffers = (two ? [0, 1] : [0]).map(() =>
        device.createBuffer({ size, usage: STORAGE }),
      );
      const pipeline = computePipeline(device, name, relaxOf(two, shape));
      const groups = [0, 1].map((half) => {
        const uniform = device.createBuffer({ size: 16, usage: 0x40 | 0x8 });
        device.queue.writeBuffer(
          uniform,
          0,
          Int32Array.of(width, height, half, stride),
        );
        const own = two ? buffers[half] : buffers[0];
        return device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: uniform } },
            { binding: 1, resource: { buffer: own } },
            ...(two
              ? [{ binding: 2, resource: { buffer: buffers[1 - half] } }]
              : []),
          ],
        });
      });
      const run = async () => {
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipeline);
        for (let k = 0; k < 16; k++) {
          pass.setBindGroup(0, groups[k & 1]);
          pass.dispatchWorkgroups(
            Math.ceil(stride / shape[0]),
            Math.ceil(height / shape[1]),
          );
        }
        pass.end();
        const from = now();
        device.queue.submit([encoder.finish()]);
        await device.queue.onSubmittedWorkDone();
        return (now() - from) / 8;
      };
      await run();
      for (let k = 0; k < 4; k++) (out[name] ??= []).push(await run());
      for (const buffer of buffers) buffer.destroy();
      await device.queue.onSubmittedWorkDone();
    }
  }
  return Object.fromEntries(
    Object.entries(out).map(([name, ms]) => [name, said(ms)]),
  );
}

/** All levels solved in the membrane's buffer alone: ms in all, and the longest submit, by how much a submit takes. */
async function solve(
  width: number,
  height: number,
  mosts: number[],
  turns = 3,
) {
  const device = await gpuDevice();
  const levels = levelsOf(width, height);
  const steps = stepsOf(levels);
  const all: Record<string, number[]> = {};
  const longest: Record<string, number[]> = {};
  const submits: Record<string, number> = {};
  const values = device.createBuffer({
    size: membraneBytes(width, height),
    usage: STORAGE,
  });
  for (let turn = 0; turn <= turns; turn++) {
    for (const most of mosts) {
      const watch = watchSubmits(device);
      const from = now();
      runSteps(device, values, levels, steps, {}, most);
      await device.queue.onSubmittedWorkDone();
      const ms = now() - from;
      const seen = await watch.stop();
      if (!turn) continue;
      (all[most] ??= []).push(ms);
      (longest[most] ??= []).push(seen.longest);
      submits[most] = seen.submits;
    }
  }
  values.destroy();
  return {
    dispatches: steps.length,
    ...Object.fromEntries(
      mosts.map((most) => [
        `${most / 1e6}M`,
        `${said(all[most])} ms, longest ${said(longest[most])} of ${submits[most]}`,
      ]),
    ),
  };
}

function patchPictures(device: GPUDevice, w: number, h: number) {
  const dest = new Float32Array(w * h * 4);
  const copied = new Float32Array(w * h * 4);
  const hole = new Uint8Array(w * h);
  let seed = 7;
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const y = (i - x) / w;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = (seed % 100) / 500;
    hole[i] =
      ((x - w / 2) / (w / 2 - 2)) ** 2 + ((y - h / 2) / (h / 2 - 2)) ** 2 < 1
        ? 1
        : 0;
    dest.fill(0.2 + (0.5 * x) / w + n, i * 4, i * 4 + 3);
    copied.fill(0.3 + (0.4 * y) / h + n, i * 4, i * 4 + 3);
    dest[i * 4 + 3] = copied[i * 4 + 3] = 1;
  }
  return {
    dest: pictureOfFloats(device, w, h, dest),
    copied: pictureOfFloats(device, w, h, copied),
    hole,
  };
}

function bitsOf(device: GPUDevice, hole: Uint8Array, w: number, h: number) {
  const texture = device.createTexture({
    size: [w, h],
    format: 'r8uint',
    usage: 0x4 | 0x2,
  });
  device.queue.writeTexture({ texture }, hole, { bytesPerRow: w }, [w, h]);
  return texture;
}

/** `count` boxes one after another by the CPU's membrane, read and put back as today, both read at once, or on the GPU. */
async function small(w: number, h: number, count: number, turns = 5) {
  const device = await gpuDevice();
  const { dest, copied, hole } = patchPictures(device, w, h);
  const levels = (data: Float32Array) => {
    for (let i = 0; i < data.length; i++) data[i] *= 255;
    return { width: w, height: h, data };
  };
  const ways: Record<string, () => Promise<unknown> | unknown> = {
    async cpu() {
      const c = levels(await floatsOf(device, copied));
      const d = levels(await floatsOf(device, dest));
      closePicture(device, pictureOfLevels(device, healPatch(d, c, hole)));
    },
    async 'cpu, read at once'() {
      const [c, d] = await Promise.all([
        floatsOf(device, copied),
        floatsOf(device, dest),
      ]);
      closePicture(
        device,
        pictureOfFloats(
          device,
          w,
          h,
          healPatch(
            { width: w, height: h, data: d },
            { width: w, height: h, data: c },
            hole,
          ).data,
        ),
      );
    },
    gpu() {
      const bits = bitsOf(device, hole, w, h);
      closePicture(device, healOnGpu(device, dest, copied, bits));
      bits.destroy();
    },
  };
  const out: Record<string, number[]> = {};
  for (let turn = 0; turn <= turns; turn++) {
    for (const [name, way] of Object.entries(ways)) {
      const from = now();
      for (let k = 0; k < count; k++) await way();
      await device.queue.onSubmittedWorkDone();
      if (turn) (out[name] ??= []).push(now() - from);
    }
  }
  return Object.fromEntries(
    Object.entries(out).map(([name, ms]) => [name, said(ms)]),
  );
}

/** Where a person patched and moved at a size goes today, step by step (ms). */
async function split(width: number, height: number) {
  const device = await gpuDevice();
  const laps: Record<string, number> = {};
  let from = now();
  const lap = async (name: string) => {
    await device.queue.onSubmittedWorkDone();
    const to = now();
    laps[name] = Math.round((laps[name] ?? 0) + to - from);
    from = now();
  };
  const row = new Float32Array(width * 4);
  const picture = newPicture(device, width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      row.fill(
        0.2 + (0.4 * y) / height + ((x * 7919 + y * 104729) % 97) / 970,
        x * 4,
        x * 4 + 3,
      );
      row[x * 4 + 3] = 1;
    }
    device.queue.writeTexture(
      { texture: picture.texture, origin: [0, y] },
      row,
      { bytesPerRow: width * 16 },
      [width, 1],
    );
  }
  await device.queue.onSubmittedWorkDone();
  from = now();
  const values = {
    mask: 'ellipse',
    maskArea: { x: 0.3, y: 0.4, width: 0.15, height: 0.4 },
    maskFeather: 0,
    maskInvert: false,
  };
  const mask = await gpuMaskOf(device, values as never, picture, () => {});
  await lap('mask drawn');
  const area = await maskAlphaOf(device, mask as never);
  closePicture(device, mask as never);
  await lap('mask read');
  const retouch = new GpuRetouch(device, picture, 'layer', null);
  const settings = {
    mode: 'move',
    byX: 40,
    byY: 0,
    planeTop: { x1: 0, y1: 0, x2: 1, y2: 0 },
    planeBottom: { x1: 0, y1: 1, x2: 1, y2: 1 },
  };
  const { landing, take } = patchPlan(area, width, height, settings);
  await lap('area moved');
  const filled = filledBox(area, width, height)!;
  await lap('hole to fill found');
  const seen = await retouch.read(filled.box, false);
  await lap('round it read');
  const made = inpaint(seen, cropOf(filled.hole, width, filled.box), {
    seed: 1,
  });
  await lap('filled');
  const put = (
    box: typeof filled.box,
    data: Parameters<typeof pictureOfLevels>[1],
    alpha: Float32Array,
  ) => {
    const brush = brushOfAlpha(device, alpha, box.width, box.height);
    const part = pictureOfLevels(device, data);
    retouch.paint(box, part, brush);
    closePicture(device, brush);
    closePicture(device, part);
  };
  put(filled.box, made, cropOf(area, width, filled.box));
  await lap('put up');
  const { hole, box } = landedBox(landing, width, height)!;
  await lap('landing found');
  const source = await retouch.read(
    { ...box, x: box.x + take.dx, y: box.y + take.dy },
    false,
  );
  const dest = await retouch.read(box);
  await lap('landing read');
  const healed = healPatch(dest, source, cropOf(hole, width, box));
  await lap('membrane');
  put(box, healed, cropOf(landing, width, box));
  await lap('landing put up');
  return laps;
}

async function info() {
  const device = await gpuDevice();
  const { vendor, architecture, description } =
    (device as any).adapterInfo ?? {};
  return {
    vendor,
    architecture,
    description,
    most: device.limits.maxStorageBufferBindingSize,
    cores: navigator.hardwareConcurrency,
  };
}

Object.assign(globalThis, { info, finest, solve, small, split });
