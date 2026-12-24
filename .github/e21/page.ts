// biome-ignore-all lint: a timing page, gone once its values are read
/*
 * E-21's questions for a Mac's GPU (docs/build/items/E-21.md, 할 것 1): how
 * long a sweep of the membrane's finest level takes by how its red and black
 * pixels are kept. (The rest it was asked first, `949b85d2`, is answered
 * there.) Bundled and run by `run.mjs`.
 */
import { gpuDevice } from '../../packages/engine/src/render/gpu/device';
import { computePipeline } from '../../packages/engine/src/render/gpu/pass';

const now = () => performance.now();
const r1 = (v: number) => Math.round(v * 10) / 10;
const mid = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
const said = (v: number[]) =>
  `${r1(mid(v))} (${r1(Math.min(...v))}-${r1(Math.max(...v))})`;
const STORAGE = 0x80 | 0x4 | 0x8;

/** How a level's red and black pixels are kept: side by side, in a buffer each, or in the halves of one. */
type Way = 'side by side' | 'two buffers' | 'two halves';
const WAYS: Way[] = ['side by side', 'two buffers', 'two halves'];

const relaxOf = (way: Way) => {
  const other = way === 'two buffers' ? 'other' : 'own';
  return /* wgsl */ `
struct U { width: i32, height: i32, half: i32, row: i32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> own: array<vec4f>;
${way === 'two buffers' ? '@group(0) @binding(2) var<storage, read> other: array<vec4f>;' : ''}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let odd = (p.y + u.half) & 1;
  let x = 2 * p.x + odd;
  if (x >= u.width || p.y >= u.height) { return; }
${
  way === 'side by side'
    ? `  let i = p.y * u.width + x;
  let left = i - 1;
  let right = i + 1;
  let up = i - u.width;
  let down = i + u.width;`
    : `  let at = p.y * u.row + p.x;
  let blacks = ${way === 'two halves' ? 'u.row * u.height' : '0'};
  let i = at + u.half * blacks;
  let o = at + (1 - u.half) * blacks;
  let left = o + odd - 1;
  let right = o + odd;
  let up = o - u.row;
  let down = o + u.row;`
}
  if (own[i].w != 0.0) { return; }
  var sum = vec3f(0.0);
  var count = 0.0;
  if (x > 0) { sum += ${other}[left].rgb; count += 1.0; }
  if (x + 1 < u.width) { sum += ${other}[right].rgb; count += 1.0; }
  if (p.y > 0) { sum += ${other}[up].rgb; count += 1.0; }
  if (p.y + 1 < u.height) { sum += ${other}[down].rgb; count += 1.0; }
  if (count > 0.0) { own[i] = vec4f(sum / count, 0.0); }
}`;
};

/** A red and a black pass over the finest level: ms, eight of them a submit, by turns. */
async function finest(width: number, height: number, turns = 3) {
  const device = await gpuDevice();
  const stride = Math.ceil(width / 2);
  const out: Record<string, number[]> = {};
  for (let turn = 0; turn < turns; turn++) {
    for (const name of WAYS) {
      const two = name === 'two buffers';
      const size = stride * height * 16 * (two ? 1 : 2);
      const buffers = (two ? [0, 1] : [0]).map(() =>
        device.createBuffer({ size, usage: STORAGE }),
      );
      const pipeline = computePipeline(device, name, relaxOf(name));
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
            Math.ceil(stride / 16),
            Math.ceil(height / 16),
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

Object.assign(globalThis, { info, finest });
