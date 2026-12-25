// biome-ignore-all lint: a timing page, gone once its values are read
/*
 * E-24 on a Mac's GPU (docs/build/items/E-24.md, to do 3 and 4; criteria 4
 * to 6): a fill with its kernels in one pass against a pass for each, by
 * turns in one page, its floats held to each other bit for bit; and what
 * the two submits over 100 ms wait for, told apart as the plan fixed it.
 * Bundled over the engine (`engine.mjs`) and run by `run.mjs`.
 */
import { benchProps, gpuContext, gpuLayer } from 'engine/render/bench';
import {
  forgetRun,
  HEAVY_SETTINGS,
  layerOf,
  onGpu,
  shotsAmong,
  workOf,
} from 'engine/render/bench-performance';
import { pictureOf } from 'engine/render/bench-pictures';
import { watchSubmits } from 'engine/render/bench-submits';
import { setMemoryBudget } from 'engine/render/cache';
import { CoverCanvas } from 'engine/render/drawing';
import { keepWarpsFound } from 'engine/render/files';
import { blendPictures } from 'engine/render/gpu/blend';
import { gpuDevice } from 'engine/render/gpu/device';
import { fillTurn } from 'engine/render/gpu/patch-match';
import {
  closePicture,
  copyInto,
  emptyPool,
  floatsOf,
  newPicture,
  pictureOfBitmap,
} from 'engine/render/gpu/picture';
import { memoryBudgetOf } from 'engine/render/memory-budget';

declare const machine: () => Promise<{ freeGB: number; swapMB: number }>;
const now = () => performance.now();
const tenth = (v: number) => Math.round(v * 10) / 10;

async function info() {
  const device = await gpuDevice();
  const { vendor, architecture } = (device as any).adapterInfo ?? {};
  return { ua: navigator.userAgent, vendor, architecture };
}

type Sized = { width: number; height: number; scale: number };

/** A row of the bench ready to run, over and over, its fill's kernels in one pass or apart. */
async function rowOf(name: string, size: Sized) {
  const row = HEAVY_SETTINGS.find((each) => each.name === name);
  if (!row) throw new Error(`no row ${name}`);
  const work = workOf(row.kind, row.work);
  const { props, layer } = layerOf(row.kind, work, row.given);
  const gpu = await onGpu(size, true, shotsAmong(props), work);
  const { device } = gpu;
  const done = () => device.queue.onSubmittedWorkDone();
  const run = async (apart: boolean, watched = false) => {
    keepWarpsFound(false);
    forgetRun(device);
    await done();
    fillTurn.apart = apart;
    const watch = watched ? watchSubmits(device, true) : null;
    const start = now();
    try {
      const made = await layer(gpu.input, gpu.context);
      await done();
      const ms = now() - start;
      await watch?.stop();
      return { made, ms, holds: watch?.holds() ?? [] };
    } finally {
      fillTurn.apart = false;
    }
  };
  const close = (made: any) => {
    if (made !== gpu.input) closePicture(device, made);
  };
  const end = () => {
    keepWarpsFound(true);
    gpu.close();
  };
  return { device, input: gpu.input, run, close, end };
}

/** One pass and a pass each, the one before the other by turns: ms of each pair. */
async function pairs(name: string, size: Sized, count: number) {
  const row = await rowOf(name, size);
  const one: number[] = [];
  const apart: number[] = [];
  const before = await machine();
  // A warm-up each way first.
  for (let pair = -1; pair < count; pair++) {
    for (const way of pair % 2 ? [true, false] : [false, true]) {
      const { made, ms } = await row.run(way);
      row.close(made);
      if (pair >= 0) (way ? apart : one).push(tenth(ms));
    }
  }
  const after = await machine();
  row.end();
  return { name, w: size.width, one, apart, before, after };
}

/** Each run's longest submit, each handed over once the one before is done: by turns. */
async function longest(name: string, size: Sized, count: number) {
  const row = await rowOf(name, size);
  const one: any[] = [];
  const apart: any[] = [];
  for (let pair = -1; pair < count; pair++) {
    for (const way of pair % 2 ? [true, false] : [false, true]) {
      const { made, holds } = await row.run(way, pair >= 0);
      row.close(made);
      if (pair < 0) continue;
      const most = holds
        .map(({ ms, of }, i) => ({ ms, of, i }))
        .sort((a, b) => b.ms - a.ms)[0];
      (way ? apart : one).push({ ...most, submits: holds.length });
    }
  }
  row.end();
  const msOf = (all: any[]) => all.map(({ ms }) => ms);
  return {
    name,
    w: size.width,
    one: msOf(one),
    apart: msOf(apart),
    of: [one, apart].map((all) => all.map(({ of, i }) => `${i} ${of}`)),
    submits: [one[0].submits, apart[0].submits],
  };
}

/** The floats of both ways bit for bit, and how many the row changed of its input. */
async function same(name: string, size: Sized) {
  const row = await rowOf(name, size);
  const bitsOf = async (way: boolean) => {
    const { made } = await row.run(way);
    const floats = await floatsOf(row.device, made);
    const { width, height } = made;
    row.close(made);
    return { bits: new Uint32Array(floats.buffer), width, height };
  };
  const differ = (a: Uint32Array, b: Uint32Array) => {
    let count = Math.abs(a.length - b.length);
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) count++;
    }
    return count;
  };
  const one = await bitsOf(false);
  let changed: number | null = null;
  if (one.width === size.width && one.height === size.height) {
    const input = await floatsOf(row.device, row.input);
    changed = differ(one.bits, new Uint32Array(input.buffer));
  }
  const apart = await bitsOf(true);
  const out: any = {
    name,
    out: `${one.width}x${one.height}`,
    floats: one.bits.length,
    'changed of its input': changed,
    'other bits': differ(one.bits, apart.bits),
  };
  if (out['other bits']) {
    const again = await bitsOf(true);
    out['a pass each, twice'] = differ(apart.bits, again.bits);
  }
  row.end();
  return out;
}

const PICTURE = {
  format: 'rgba32float' as const,
  // As `newPicture` makes one (gpu/picture.ts).
  usage: 1 | 2 | 4 | 8 | 16,
};

/**
 * U0 to U3: a canvas put up on a float texture, each new or used. The
 * canvas is the largest the graph's layer takes up, drawn by its own
 * drawing on a `CoverCanvas` as the layer draws it, in the task that puts
 * it up; the used one has a pixel drawn anew, or it would be no new copy.
 */
async function ups(w: number, h: number, turns: number) {
  const device = await gpuDevice();
  const { queue } = device;
  const done = () => queue.onSubmittedWorkDone();
  const layer = gpuLayer('graph', benchProps('graph'))!;
  const input = pictureOfBitmap(device, pictureOf(w, h));
  // The largest drawing of the layer: what it is asked with, to be asked again.
  const draw = CoverCanvas.prototype.draw;
  let most: any = null;
  CoverCanvas.prototype.draw = function (this: CoverCanvas, ...given) {
    const cover = draw.apply(this, given);
    if (cover && cover.width * cover.height > (most?.px ?? 0)) {
      most = {
        px: cover.width * cover.height,
        w: cover.width,
        h: cover.height,
        of: [this.width, this.height],
        given: [structuredClone(given[0]), [...given[1]], given[2], given[3]],
      };
    }
    return cover;
  } as typeof draw;
  const made = await layer(input, gpuContext(device, null, 1, input));
  CoverCanvas.prototype.draw = draw;
  closePicture(device, made);
  closePicture(device, input);
  emptyPool();
  await done();
  const size = [most.w, most.h] as [number, number];
  const fresh = () => device.createTexture({ size, ...PICTURE });
  const drawn = () =>
    new CoverCanvas(most.of[0], most.of[1]).draw(
      ...(most.given as Parameters<typeof draw>),
    )!.canvas;
  const put = async (canvas: OffscreenCanvas, texture: GPUTexture) => {
    const start = now();
    queue.copyExternalImageToTexture(
      { source: canvas, origin: [0, 0] },
      { texture, premultipliedAlpha: false },
      size,
    );
    await done();
    return tenth(now() - start);
  };
  const canvas = drawn();
  const texture = fresh();
  await put(canvas, texture);
  // The drawing asked again is the layer's: its cover is there.
  const floats = await floatsOf(device, {
    texture,
    width: size[0],
    height: size[1],
  });
  let shown = 0;
  for (let i = 3; i < floats.length; i += 4) if (floats[i]) shown++;
  await put(canvas, texture);
  const used = canvas.getContext('2d')!;
  const ways = {
    U0: { canvas: false, texture: false },
    U1: { canvas: false, texture: true },
    U2: { canvas: true, texture: false },
    U3: { canvas: true, texture: true },
  };
  type Way = keyof typeof ways;
  // Each way after every other as often as after any.
  const orders: Way[][] = [
    ['U0', 'U1', 'U3', 'U2'],
    ['U1', 'U2', 'U0', 'U3'],
    ['U2', 'U3', 'U1', 'U0'],
    ['U3', 'U0', 'U2', 'U1'],
  ];
  const ms: Record<Way, number[]> = { U0: [], U1: [], U2: [], U3: [] };
  // Not in a put's time, as E-22 took it: making the texture, and the
  // page's own part of drawing the canvas.
  const texturesMade: number[] = [];
  const canvasesDrawn: number[] = [];
  const state: unknown[] = [];
  for (let turn = 0; turn < turns; turn++) {
    state.push(await machine());
    for (const way of orders[turn % 4]) {
      const is = ways[way];
      let start = now();
      const onto = is.texture ? fresh() : texture;
      await done();
      if (is.texture) texturesMade.push(tenth(now() - start));
      start = now();
      const from = is.canvas ? drawn() : canvas;
      if (is.canvas) canvasesDrawn.push(tenth(now() - start));
      else used.fillRect(turn, 0, 1, 1);
      ms[way].push(await put(from, onto));
      if (is.canvas) from.width = 0;
      if (is.texture) onto.destroy();
      await done();
    }
  }
  texture.destroy();
  return { size, ...ms, texturesMade, canvasesDrawn, shown, state };
}

const TOUCH = 64;

/**
 * P0, P4 and P5: a layer laid on a picture (`blendPictures`), its output
 * used just before (P0), or, as `heal 100 spots` ends: 600 short submits in
 * three seconds that read the picture below and read and write the layer,
 * then the layer copied whole into a picture idle meanwhile, then the
 * layer laid on, its output idle meanwhile too (P4), or a pixel of it
 * copied on every 0.3 s (P5). Every submit once the one before is done.
 */
async function wholes(w: number, h: number, turns: number, shorts: number) {
  const device = await gpuDevice();
  const { queue } = device;
  const done = () => queue.onSubmittedWorkDone();
  const below = pictureOfBitmap(device, pictureOf(w, h));
  const layer = pictureOfBitmap(device, pictureOf(w, h));
  emptyPool();
  const kept = newPicture(device, w, h);
  copyInto(device, layer, kept, 0, 0);
  const module = device.createShaderModule({
    code: `
@group(0) @binding(0) var below: texture_2d<f32>;
@group(0) @binding(1) var layer: texture_2d<f32>;
@group(0) @binding(2) var out: texture_storage_2d<rgba32float, write>;
@group(0) @binding(3) var<uniform> at: vec2u;
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = id.xy + at;
  textureStore(out, id.xy, mix(textureLoad(below, p, 0), textureLoad(layer, p, 0), 0.5));
}`,
  });
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module, entryPoint: 'main' },
  });
  const spot = device.createTexture({ size: [TOUCH, TOUCH], ...PICTURE });
  const uniform = device.createBuffer({ size: 16, usage: 0x40 | 0x8 });
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: below.texture.createView() },
      { binding: 1, resource: layer.texture.createView() },
      { binding: 2, resource: spot.createView() },
      { binding: 3, resource: { buffer: uniform } },
    ],
  });
  const submitted = async (work: (encoder: GPUCommandEncoder) => void) => {
    const encoder = device.createCommandEncoder();
    work(encoder);
    const start = now();
    queue.submit([encoder.finish()]);
    await done();
    return now() - start;
  };
  /** One short submit: a place of both read, or what came of it written on the layer. */
  const short = (k: number) => {
    const place = k >> 1;
    const x = (place * 1709) % (w - TOUCH);
    const y = (place * 977) % (h - TOUCH);
    if (k % 2) {
      return submitted((encoder) =>
        encoder.copyTextureToTexture(
          { texture: spot },
          { texture: layer.texture, origin: [x, y] },
          [TOUCH, TOUCH],
        ),
      );
    }
    queue.writeBuffer(uniform, 0, new Uint32Array([x, y, 0, 0]));
    return submitted((encoder) => {
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(TOUCH / 16, TOUCH / 16);
      pass.end();
    });
  };
  // The one picture of its size in the pool: every blend's output.
  let output: GPUTexture | null = null;
  const laid = async () => {
    const start = now();
    const made = blendPictures(device, below, layer, 100, 'source-over', true);
    await done();
    const ms = now() - start;
    if (output && made.texture !== output) throw new Error('a new output');
    output = made.texture;
    closePicture(device, made);
    return ms;
  };
  await laid();
  await laid();
  const every = shorts / 10;
  const ending = async (touching: boolean) => {
    const start = now();
    const touched: number[] = [];
    let most = 0;
    for (let k = 0; k < shorts; k++) {
      const due = start + (k * 3000) / 600;
      const left = due - now();
      if (left > 0) await new Promise((go) => setTimeout(go, left));
      most = Math.max(most, await short(k));
      if (touching && k % every === every - 1) {
        touched.push(
          await submitted((encoder) =>
            encoder.copyTextureToTexture(
              { texture: spot },
              { texture: output! },
              [1, 1],
            ),
          ),
        );
      }
    }
    const idle = now() - start;
    const from = now();
    copyInto(device, layer, kept, 0, 0);
    await done();
    const copy = now() - from;
    return {
      blend: await laid(),
      copy,
      idle,
      short: most,
      touch: Math.max(0, ...touched),
    };
  };
  const orders = [
    ['P0', 'P4', 'P5'],
    ['P4', 'P5', 'P0'],
    ['P5', 'P0', 'P4'],
    ['P0', 'P5', 'P4'],
    ['P5', 'P4', 'P0'],
    ['P4', 'P0', 'P5'],
  ];
  const ms: Record<string, number[]> = { P0: [], P4: [], P5: [] };
  const more: Record<string, Record<string, number[]>> = { P4: {}, P5: {} };
  const state: unknown[] = [];
  for (let turn = 0; turn < turns; turn++) {
    state.push(await machine());
    for (const way of orders[turn % 6]) {
      await done();
      if (way === 'P0') {
        await laid();
        await laid();
        ms.P0.push(tenth(await laid()));
        continue;
      }
      const { blend, ...rest } = await ending(way === 'P5');
      ms[way].push(tenth(blend));
      for (const [name, value] of Object.entries(rest)) {
        (more[way][name] ??= []).push(tenth(value));
      }
    }
  }
  return { w, h, ...ms, more, state };
}

// As the bench's own page has it on the runner: 70 % of the 8 GB it is told.
setMemoryBudget(memoryBudgetOf(8 * 1024 ** 3));
Object.assign(globalThis, { info, pairs, longest, same, ups, wholes });
