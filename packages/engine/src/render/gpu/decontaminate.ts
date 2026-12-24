import { CELL, type Cells, noCells } from '../../core/cells';
import {
  FIRST_REACH,
  INSIDE,
  LAST_REACH,
  LEAST_WEIGHT,
} from '../../selection/decontaminate';
import { boxBlurCells, cellsBlurPlan, pieceOf, UNPREMULTIPLY } from './blur';
import { cellList, WGSL_CELL } from './cells';
import { BUFFER, MAP_READ } from './flags';
import { computePipeline, type PixelPass, runPixelPass } from './pass';
import {
  closeFloats,
  closePicture,
  copyOfPicture,
  newFloats,
  newPicture,
  type Picture,
} from './picture';

/*
 * Worker only. Photoshop's Decontaminate Colors on the GPU
 * (`selection/decontaminate.ts` does it on the CPU in 8 bits): each pixel
 * on a mask's soft edge takes on the mean color of the fully shown pixels
 * nearest it, by how little of it shows. The mean over a reach is a blur
 * of the fully shown pixels weighted by their alpha (premultiplied: what
 * comes out is that mean, and the weight found as its alpha). It looks
 * from the smallest reach out, each pixel taking the first that finds
 * any, and stops once every pixel on the edge has its color, as the CPU
 * does. An edge is little of a picture, so only the cells of it that hold
 * a pixel still looking are worked out (`core/cells.ts`), and of the
 * blurs only what those read: the same bits as over all of it.
 */

/**
 * Where a mask in floats would round to a level shown at all, and to one
 * counted as fully shown, as the 8-bit masks are.
 */
const SHOWN_AT_ALL = 0.5 / 255;
const FULLY_SHOWN = (INSIDE - 0.5) / 255;

/** Which channel of its picture a mask is in: a layer's mask its alpha, Defringe's (`fringeShader`) its one. */
type MaskIn = 'a' | 'r';

/** The fully shown pixels, premultiplied by their alpha; nothing elsewhere. */
const insidePass = (channel: MaskIn): PixelPass => ({
  name: 'decontaminate: inside',
  values: ['inside'],
  pictures: ['mask'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (textureLoad(mask, here, 0).${channel} < values.inside) { return vec4f(0.0); }
  return vec4f(color.rgb * color.a, color.a);
}
`,
});

/** Threads a cell takes: each one half a row of it, 32 pixels, a bit each of a word. */
const THREADS = CELL * 2;

/**
 * A pass over the pixels still looking for a color, kept as bits (`left`):
 * `word_of` is what is left of a word, given the first of its 32 pixels
 * and what was. Each cell with any left is told (`asked`).
 */
const leftShader = (channel: MaskIn, code: string) => /* wgsl */ `
struct Values { across: u32, some: f32, inside: f32, least: f32, strength: f32 }
@group(0) @binding(0) var<uniform> values: Values;
@group(0) @binding(1) var<storage, read> cells: array<u32>;
@group(0) @binding(2) var<storage, read_write> left: array<u32>;
@group(0) @binding(3) var<storage, read_write> asked: array<atomic<u32>>;
@group(0) @binding(4) var mask: texture_2d<f32>;
fn mask_at(p: vec2u) -> f32 { return textureLoad(mask, p, 0).${channel}; }
${WGSL_CELL}
${code}
@compute @workgroup_size(${THREADS})
fn main(
  @builtin(local_invocation_index) i: u32,
  @builtin(workgroup_id) group: vec3u,
) {
  let cell = cell_of(group);
  if (cell.x == NO_CELL.x) { return; }
  let k = cell.y * values.across + cell.x;
  let at = k * ${THREADS}u + i;
  let word = word_of(cell * ${CELL}u + vec2u((i % 2u) * 32u, i / 2u), left[at]);
  left[at] = word;
  if (word != 0u) { atomicStore(&asked[k], 1u); }
}
`;

/** Every pixel on the mask's edge: neither none nor all of it shown. */
const EDGE = /* wgsl */ `
fn word_of(first: vec2u, before: u32) -> u32 {
  let size = textureDimensions(mask);
  var word = 0u;
  if (first.y >= size.y) { return word; }
  for (var i = 0u; i < 32u && first.x + i < size.x; i++) {
    let m = mask_at(vec2u(first.x + i, first.y));
    if (!(m < values.some || m >= values.inside)) { word |= 1u << i; }
  }
  return word;
}
`;

/** Those that found a color (`near`, straight, its alpha the weight found) take it; the rest go on looking. */
const RECOLOR = /* wgsl */ `
@group(0) @binding(5) var layer: texture_2d<f32>;
@group(0) @binding(6) var near: texture_2d<f32>;
@group(0) @binding(7) var output: texture_storage_2d<rgba32float, write>;
fn word_of(first: vec2u, before: u32) -> u32 {
  var word = before;
  for (var looking = before; looking != 0u; looking &= looking - 1u) {
    let i = countTrailingZeros(looking);
    let p = vec2u(first.x + i, first.y);
    let found = textureLoad(near, p, 0);
    if (found.a < values.least) { continue; }
    word &= ~(1u << i);
    let color = textureLoad(layer, p, 0);
    let t = values.strength * (1.0 - mask_at(p));
    textureStore(output, p, vec4f(color.rgb + (found.rgb - color.rgb) * t, color.a));
  }
  return word;
}
`;

/** The pixels still looking for a color, on the GPU, and what tells the CPU which cells hold any. */
function lookingFor(device: GPUDevice, mask: Picture, strength: number) {
  const every = noCells(mask.width, mask.height);
  every.asked.fill(1);
  const count = every.asked.length;
  const buffer = (size: number, usage: number) =>
    device.createBuffer({ label: 'decontaminate', size, usage });
  const values = buffer(32, BUFFER.UNIFORM | BUFFER.COPY_DST);
  const numbers = new ArrayBuffer(32);
  new Uint32Array(numbers)[0] = every.across;
  new Float32Array(numbers).set(
    [SHOWN_AT_ALL, FULLY_SHOWN, LEAST_WEIGHT, strength],
    1,
  );
  device.queue.writeBuffer(values, 0, numbers);
  const left = buffer(count * THREADS * 4, BUFFER.STORAGE);
  const asked = buffer(
    count * 4,
    BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST,
  );
  const read = buffer(count * 4, BUFFER.COPY_DST | BUFFER.MAP_READ);
  return {
    every,
    /** Runs `code` over `cells`, its pictures bound from 4 on: the cells with a pixel left, null when none has. */
    async run(
      code: string,
      cells: Cells,
      pictures: readonly Picture[],
    ): Promise<Cells | null> {
      const list = cellList(device, cells);
      const pipeline = computePipeline(device, 'decontaminate', code);
      const encoder = device.createCommandEncoder({ label: 'decontaminate' });
      encoder.clearBuffer(asked);
      const pass = encoder.beginComputePass({ label: 'decontaminate: left' });
      pass.setPipeline(pipeline);
      const buffers = [values, list.buffer, left, asked];
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            ...buffers.map((each) => ({ buffer: each })),
            ...pictures.map(({ texture }) => texture.createView()),
          ].map((resource, binding) => ({ binding, resource })),
        }),
      );
      pass.dispatchWorkgroups(...list.groups);
      pass.end();
      encoder.copyBufferToBuffer(asked, 0, read, 0, count * 4);
      device.queue.submit([encoder.finish()]);
      list.buffer.destroy();
      await read.mapAsync(MAP_READ);
      const said = Uint8Array.from(new Uint32Array(read.getMappedRange()));
      read.unmap();
      return said.includes(1) ? { ...cells, asked: said } : null;
    },
    close() {
      for (const each of [values, left, asked, read]) each.destroy();
    },
  };
}

/**
 * A layer's picture with the colors along its mask's soft edge taken from
 * those fully inside (`render/blend.ts`'s `decontaminated`), `amount`
 * 0–100: a new picture; `layer` and `mask` (a picture whose alpha is the
 * mask, the layer's size) are left to the caller. Returns `layer` itself
 * when the amount is none or the mask has no soft edge.
 */
export const decontaminatedPicture = (
  device: GPUDevice,
  layer: Picture,
  mask: Picture,
  amount: number,
): Promise<Picture> => decontaminatedBy(device, layer, mask, 'a', amount);

async function decontaminatedBy(
  device: GPUDevice,
  layer: Picture,
  mask: Picture,
  channel: MaskIn,
  amount: number,
): Promise<Picture> {
  const strength = Math.max(0, Math.min(100, amount)) / 100;
  if (!strength) return layer;
  const { width, height } = layer;
  const short = Math.min(width, height);
  const looking = lookingFor(device, mask, strength);
  const held = new Set<Picture>();
  const hold = (picture: Picture) => {
    held.add(picture);
    return picture;
  };
  const letGo = (picture: Picture) => {
    held.delete(picture);
    closePicture(device, picture);
  };
  try {
    let left = await looking.run(leftShader(channel, EDGE), looking.every, [
      mask,
    ]);
    if (!left) return layer;
    // The fully shown pixels, as far as the blurs have read them.
    const shown = hold(newPicture(device, width, height));
    const made = noCells(width, height);
    let out: Picture | null = null;
    for (let reach = FIRST_REACH; left && reach <= LAST_REACH; reach *= 2) {
      const sigma = Math.max(1, (reach / 100) * short);
      const { blurs, reads } = cellsBlurPlan(left, width, height, sigma);
      const lacking = reads.asked.map((yes, k) => yes & ~made.asked[k]);
      if (lacking.includes(1)) {
        runPixelPass(
          device,
          insidePass(channel),
          layer,
          { inside: FULLY_SHOWN },
          {
            pictures: { mask },
            into: { picture: shown, cells: { ...reads, asked: lacking } },
          },
        );
        lacking.forEach((yes, k) => {
          made.asked[k] |= yes;
        });
      }
      const blurred = hold(boxBlurCells(device, shown, blurs));
      const near = hold(newPicture(device, width, height));
      runPixelPass(
        device,
        UNPREMULTIPLY,
        blurred,
        {},
        { into: { picture: near, cells: left } },
      );
      letGo(blurred);
      out ??= hold(copyOfPicture(device, layer));
      left = await looking.run(leftShader(channel, RECOLOR), left, [
        mask,
        layer,
        near,
        out,
      ]);
      letGo(near);
    }
    if (!out) return layer;
    held.delete(out);
    return out;
  } finally {
    for (const picture of held) closePicture(device, picture);
    looking.close();
  }
}

/**
 * Defringe's mask (`filters/matting.ts`), one float a pixel: 0 where the
 * picture is clear (its alpha would round to no level), a level where it
 * is drawn within reach of the clear (a square, as `dilate`), 1 farther
 * in. Two passes, a thread a piece of a line, counting the clear pixels in
 * a window slid along it: `rows` says where a row has any in reach, then
 * the columns of that give the mask.
 */
const fringeShader = (rows: boolean) => /* wgsl */ `
struct Values { radius: u32, piece: u32, clear: f32 }
@group(0) @binding(0) var<uniform> values: Values;
@group(0) @binding(1) var output: texture_storage_2d<r32float, write>;
@group(0) @binding(2) var picture: texture_2d<f32>;
${rows ? '' : '@group(0) @binding(3) var in_rows: texture_2d<f32>;'}
fn place(line: u32, i: u32) -> vec2u { return ${rows ? 'vec2u(i, line)' : 'vec2u(line, i)'}; }
fn is_clear(p: vec2u) -> bool { return textureLoad(picture, p, 0).a < values.clear; }
fn counted(p: vec2u) -> u32 {
  return select(0u, 1u, ${rows ? 'is_clear(p)' : 'textureLoad(in_rows, p, 0).r > 0.0'});
}
fn value_of(p: vec2u, near: bool) -> f32 {
${
  rows
    ? '  return select(0.0, 1.0, near);'
    : `  if (is_clear(p)) { return 0.0; }
  return select(1.0, 1.0 / 255.0, near);`
}
}
@compute @workgroup_size(${CELL})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(picture);
  let length = ${rows ? 'size.x' : 'size.y'};
  let line = id.x;
  let start = id.y * values.piece;
  if (line >= ${rows ? 'size.y' : 'size.x'} || start >= length) { return; }
  let r = values.radius;
  var count = 0u;
  for (var k = start - min(start, r); k < min(length, start + r + 1u); k++) {
    count += counted(place(line, k));
  }
  for (var i = start; i < min(length, start + values.piece); i++) {
    let p = place(line, i);
    textureStore(output, p, vec4f(value_of(p, count > 0u), 0.0, 0.0, 1.0));
    if (i + r + 1u < length) { count += counted(place(line, i + r + 1u)); }
    if (i >= r) { count -= counted(place(line, i - r)); }
  }
}
`;

/** One way of `fringeShader` over `picture`, `reads` what else it reads. */
function fringePass(
  device: GPUDevice,
  picture: Picture,
  radius: number,
  rows: boolean,
  reads: readonly GPUTexture[],
): GPUTexture {
  const { width, height } = picture;
  const [length, lines] = rows ? [width, height] : [height, width];
  const piece = pieceOf(length, radius);
  const numbers = new ArrayBuffer(16);
  new Uint32Array(numbers).set([radius, piece]);
  new Float32Array(numbers)[2] = SHOWN_AT_ALL;
  const values = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(values, 0, numbers);
  const output = newFloats(device, width, height);
  const label = 'defringe: fringe';
  const pipeline = computePipeline(device, label, fringeShader(rows));
  const encoder = device.createCommandEncoder({ label });
  const pass = encoder.beginComputePass({ label });
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { buffer: values },
        ...[output, picture.texture, ...reads].map((each) => each.createView()),
      ].map((resource, binding) => ({ binding, resource })),
    }),
  );
  pass.dispatchWorkgroups(Math.ceil(lines / CELL), Math.ceil(length / piece));
  pass.end();
  device.queue.submit([encoder.finish()]);
  values.destroy();
  return output;
}

/**
 * Photoshop's Defringe (`filters/matting.ts`'s `defringe`, in floats): the
 * pixels drawn within `reach` pixels (a square, as `dilate`) of where the
 * picture is clear take the colors of the nearest ones farther in. A new
 * picture, or `picture` itself when nothing of it is clear; `picture` is
 * left to the caller.
 */
export async function defringedPicture(
  device: GPUDevice,
  picture: Picture,
  reach: number,
): Promise<Picture> {
  const radius = Math.max(1, Math.round(reach));
  const inRows = fringePass(device, picture, radius, true, []);
  const texture = fringePass(device, picture, radius, false, [inRows]);
  closeFloats(device, inRows);
  try {
    const { width, height } = picture;
    const mask = { texture, width, height };
    return await decontaminatedBy(device, picture, mask, 'r', 100);
  } finally {
    closeFloats(device, texture);
  }
}
