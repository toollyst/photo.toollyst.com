import {
  BUFFER,
  MAP_READ,
} from '../../../packages/engine/src/render/gpu/flags';
import {
  type PixelPass,
  runPixelPass,
} from '../../../packages/engine/src/render/gpu/pass';
import {
  closePicture,
  newPicture,
  type Picture,
} from '../../../packages/engine/src/render/gpu/picture';

/*
 * Worker only. A rank filter on the GPU (`filters/stylize.ts`'s
 * `rankFilter`): each channel the value of a given rank in the square
 * `radius` pixels round each pixel, edges held. The minimum and maximum
 * are separable (a line across, then down). In a 3 × 3 window each
 * pixel picks its value out exactly. A larger one keeps a
 * histogram of the window as it slides along a row, as the 8-bit filter
 * does, but of values in steps of a sixteenth of a level: an order
 * statistic of values in steps is the step of the order statistic, so the
 * result is within half a step (1/8160) of the exact one, and exact on a
 * picture of whole levels (each level is a step). Values past 0–1 are
 * counted too: the range a histogram holds is gone over as many times as
 * the picture's values need.
 */

/** Steps of a value: 16 a level, so whole levels are whole steps. */
const STEPS = 255 * 16;
/** Steps a histogram holds, 64 to a coarse bin, two counts a word. */
const FINE = 64;
const COARSE = 120;
const BINS = FINE * COARSE;
/**
 * Words of one histogram in memory: the fine counts, and the coarse ones
 * kept there between runs (a run counts them in its workgroup's memory).
 */
const WORDS = (BINS + COARSE) / 2;
/**
 * Histograms at once, each thread sliding its own along part of a row:
 * enough to fill the GPU, their counts under 128 MB.
 */
const THREADS = 8192;
/** Pixels of a row one thread slides over, at most. */
const SEGMENT = 1024;
/** Window columns a run takes in and out per pixel, about. */
const RUN_COLUMNS = 2048;
const WORKGROUP = 64;

/** The minimum or maximum along a line, rows or columns, edges held. */
const LINE: PixelPass = {
  name: 'rank line',
  values: ['radius', 'across', 'most'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let r = i32(values.radius);
  let step = select(vec2i(0, 1), vec2i(1, 0), values.across == 1.0);
  var m = color.rgb;
  for (var d = -r; d <= r; d++) {
    let c = load_at(input, vec2i(here) + step * d).rgb;
    m = select(min(m, c), max(m, c), values.most == 1.0);
  }
  return vec4f(m, color.a);
}
`,
};

/**
 * Largest radius picked out directly, value by value: past 3 × 3 the
 * histogram is quicker (24 MP: 5 × 5 1.7 s picked, 1.5 s by histogram).
 */
const SMALL = 1;

/**
 * A small window's rank, exactly: each channel the window's value with
 * at most \`goal\` values below it and more than \`goal\` at or below it.
 */
const PICKED: PixelPass = {
  name: 'rank picked',
  values: ['radius', 'goal'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let r = i32(values.radius);
  let goal = u32(values.goal);
  var window: array<vec3f, ${(2 * SMALL + 1) ** 2}>;
  var n = 0u;
  for (var dy = -r; dy <= r; dy++) {
    for (var dx = -r; dx <= r; dx++) {
      window[n] = load_at(input, vec2i(here) + vec2i(dx, dy)).rgb;
      n++;
    }
  }
  var out = color.rgb;
  for (var c = 0u; c < 3u; c++) {
    for (var i = 0u; i < n; i++) {
      let v = window[i][c];
      var below = 0u;
      var same = 0u;
      for (var j = 0u; j < n; j++) {
        let w = window[j][c];
        below += select(0u, 1u, w < v);
        same += select(0u, 1u, w == v);
      }
      if (below <= goal && goal < below + same) {
        out[c] = v;
        break;
      }
    }
  }
  return vec4f(out, color.a);
}
`,
};

/** The least and greatest color value, as ordered bits, into `extremes`. */
const EXTREMES = /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> extremes: array<atomic<u32>, 2>;
var<workgroup> least: atomic<u32>;
var<workgroup> most: atomic<u32>;
// Float bits in an order that sorts as the floats do.
fn ordered(v: f32) -> u32 {
  let b = bitcast<u32>(v);
  return select(b | 0x80000000u, ~b, (b & 0x80000000u) != 0u);
}
@compute @workgroup_size(256)
fn main(
  @builtin(local_invocation_index) index: u32,
  @builtin(workgroup_id) group: vec3u,
  @builtin(num_workgroups) groups: vec3u,
) {
  if (index == 0u) {
    atomicStore(&least, 0xffffffffu);
    atomicStore(&most, 0u);
  }
  workgroupBarrier();
  let size = textureDimensions(input);
  let total = size.x * size.y;
  var lo = 0xffffffffu;
  var hi = 0u;
  for (var p = group.x * 256u + index; p < total; p += groups.x * 256u) {
    let c = textureLoad(input, vec2u(p % size.x, p / size.x), 0).rgb;
    for (var k = 0u; k < 3u; k++) {
      let o = ordered(c[k]);
      lo = min(lo, o);
      hi = max(hi, o);
    }
  }
  atomicMin(&least, lo);
  atomicMax(&most, hi);
  workgroupBarrier();
  if (index == 0u) {
    atomicMin(&extremes[0], atomicLoad(&least));
    atomicMax(&extremes[1], atomicLoad(&most));
  }
}
`;

/**
 * One run over a value range for a band of rows: each thread slides its
 * own histogram (fine counts in \`counts\`, word by word across the
 * threads, so threads on neighbouring rows, which see like values, touch
 * neighbouring words; coarse counts in the workgroup's memory) a few
 * pixels on along part of a row in one channel, and where a pixel's rank
 * falls in the range, writes the value there into \`out\` (rows of RGBA
 * floats, \`stride\` floats apart). The next run goes on from there, so no
 * single one keeps the GPU long.
 */
const HISTOGRAM = /* wgsl */ `
struct Params {
  radius: i32,
  goal: u32,
  base: i32,
  stride: u32,
  top: u32,
  rows: u32,
  parts: u32,
  first: u32,
  done: u32,
  pixels: u32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;
@group(0) @binding(3) var<storage, read_write> counts: array<u32>;
// Each thread's \`held\` and \`below\`, kept from one run to the next.
@group(0) @binding(4) var<storage, read_write> state: array<u32>;

const FINE = ${FINE}u;
const COARSE = ${COARSE}u;
const BINS = ${BINS};
const THREADS = ${THREADS}u;
// Where the coarse counts start, after the fine ones (two to a word).
const COARSE_AT = ${BINS / 2}u;

var<private> me: u32;
var<private> lane: u32;
var<private> channel: u32;
// Each thread's coarse counts, two to a word, lane by lane.
var<workgroup> near: array<u32, ${(COARSE / 2) * WORKGROUP}>;
fn near_at(c: u32) -> u32 { return (c >> 1u) * ${WORKGROUP}u + lane; }
// The coarse bin the last pixel's rank was in, and how many values lie
// below it.
var<private> held: u32;
var<private> below: u32;

fn word(i: u32) -> u32 { return i * THREADS + me; }

fn value_at(x: i32, y: i32) -> f32 {
  let last = vec2i(textureDimensions(input)) - 1;
  return textureLoad(input, vec2u(clamp(vec2i(x, y), vec2i(0), last)), 0)[channel];
}

// The value's step from this go's first step; its coarse bin, −1 below
// the range and COARSE above it.
fn step_of(v: f32) -> i32 {
  return i32(round(clamp(v * ${STEPS}.0, -2e9, 2e9))) - params.base;
}
fn coarse_of(s: i32) -> i32 {
  if (s < 0) { return -1; }
  if (s >= BINS) { return i32(COARSE); }
  return s / i32(FINE);
}

fn count(v: f32, add: bool) {
  let s = step_of(v);
  let c = coarse_of(s);
  if (c >= 0 && c < i32(COARSE)) {
    let one = 1u << ((u32(s) & 1u) * 16u);
    let f = word(u32(s) >> 1u);
    let k = near_at(u32(c));
    let unit = 1u << ((u32(c) & 1u) * 16u);
    if (add) {
      counts[f] += one;
      near[k] += unit;
    } else {
      counts[f] -= one;
      near[k] -= unit;
    }
  }
  if (c < i32(held)) {
    if (add) { below += 1u; } else { below -= 1u; }
  }
}

fn coarse_count(c: u32) -> u32 {
  return (near[near_at(c)] >> ((c & 1u) * 16u)) & 0xffffu;
}
fn fine_count(s: u32) -> u32 {
  return (counts[word(s >> 1u)] >> ((s & 1u) * 16u)) & 0xffffu;
}

// The rank's value at (x, y), when it lies in this go's range.
fn answer(x: i32, y: i32) {
  let t = params.goal;
  while (held > 0u && below > t) {
    held -= 1u;
    below -= coarse_count(held);
  }
  loop {
    let n = coarse_count(held);
    if (below + n > t || held == COARSE - 1u) { break; }
    below += n;
    held += 1u;
  }
  // Below or above this go's range: another go writes it.
  if (below > t || below + coarse_count(held) <= t) { return; }
  var s = held * FINE;
  var b = below;
  loop {
    let n = fine_count(s);
    if (b + n > t) { break; }
    b += n;
    s += 1u;
  }
  out[u32(y) * params.stride + u32(x) * 4u + channel] =
    f32(i32(s) + params.base) / ${STEPS}.0;
}

@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(global_invocation_id) id: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  me = id.x;
  lane = index;
  let rows = params.rows;
  if (me >= rows * params.parts * 3u) { return; }
  // Neighbouring threads take neighbouring rows of the same part.
  let row = me % rows;
  let part = (me / rows) % params.parts;
  channel = me / (rows * params.parts);
  let size = textureDimensions(input);
  let span = (size.x + params.parts - 1u) / params.parts;
  let x0 = i32(part * span);
  let x1 = min(x0 + i32(span), i32(size.x));
  let y = i32(params.top + row);
  let r = params.radius;
  // A run goes on from where the last one stopped, \`pixels\` more.
  let start = x0 + i32(params.done);
  let end = min(start + i32(params.pixels), x1);
  if (start >= end) { return; }
  if (params.done == 0u) {
    for (var i = 0u; i < COARSE_AT; i++) { counts[word(i)] = 0u; }
    for (var i = 0u; i < COARSE / 2u; i++) { near[i * ${WORKGROUP}u + lane] = 0u; }
    held = 0u;
    below = 0u;
    // Alpha is the input's, written once.
    if (params.first == 1u && channel == 0u) {
      for (var x = x0; x < x1; x++) {
        out[u32(y) * params.stride + u32(x) * 4u + 3u] =
          textureLoad(input, vec2u(u32(x), u32(y)), 0).a;
      }
    }
    // The first pixel's window.
    for (var dy = -r; dy <= r; dy++) {
      for (var dx = -r; dx <= r; dx++) {
        count(value_at(x0 + dx, y + dy), true);
      }
    }
  } else {
    held = state[me * 2u];
    below = state[me * 2u + 1u];
    for (var i = 0u; i < COARSE / 2u; i++) {
      near[i * ${WORKGROUP}u + lane] = counts[word(COARSE_AT + i)];
    }
  }
  for (var x = start; x < end; x++) {
    if (x > x0) {
      // Slid one pixel on: the column left behind out, the new one in.
      for (var dy = -r; dy <= r; dy++) {
        count(value_at(x - 1 - r, y + dy), false);
        count(value_at(x + r, y + dy), true);
      }
    }
    answer(x, y);
  }
  state[me * 2u] = held;
  state[me * 2u + 1u] = below;
  for (var i = 0u; i < COARSE / 2u; i++) {
    counts[word(COARSE_AT + i)] = near[i * ${WORKGROUP}u + lane];
  }
}
`;

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, name: string, code: string) {
  let made = pipelines.get(device);
  if (!made) {
    made = new Map();
    pipelines.set(device, made);
  }
  let pipeline = made.get(name);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: name,
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: name, code }),
        entryPoint: 'main',
      },
    });
    made.set(name, pipeline);
  }
  return pipeline;
}

/** Ordered bits back to the float. */
function floatOf(bits: number): number {
  const b = bits & 0x80000000 ? bits & 0x7fffffff : ~bits >>> 0;
  return new Float32Array(new Uint32Array([b]).buffer)[0];
}

/** The least and greatest of the picture's color values. */
async function extremesOf(
  device: GPUDevice,
  picture: Picture,
): Promise<[number, number]> {
  const extremes = device.createBuffer({
    size: 8,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(extremes, 0, new Uint32Array([0xffffffff, 0]));
  const read = device.createBuffer({
    size: 8,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const pipeline = pipelineOf(device, 'rank extremes', EXTREMES);
  const encoder = device.createCommandEncoder({ label: 'rank extremes' });
  const compute = encoder.beginComputePass();
  compute.setPipeline(pipeline);
  compute.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: { buffer: extremes } },
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.max(
      1,
      Math.min(512, Math.ceil((picture.width * picture.height) / 256)),
    ),
  );
  compute.end();
  encoder.copyBufferToBuffer(extremes, 0, read, 0, 8);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const [lo, hi] = new Uint32Array(read.getMappedRange().slice(0));
  read.unmap();
  read.destroy();
  extremes.destroy();
  return [floatOf(lo), floatOf(hi)];
}

/** The rank by histograms: as many goes over value ranges as the picture's values span. */
async function histogramRank(
  device: GPUDevice,
  picture: Picture,
  r: number,
  target: number,
): Promise<Picture> {
  const { width, height } = picture;
  const [least, most] = await extremesOf(device, picture);
  const first = Math.round(Math.max(-2e9, least * STEPS));
  const last = Math.round(Math.min(2e9, most * STEPS));
  const goes = Number.isFinite(first + last)
    ? Math.max(1, Math.ceil((last - first + 1) / BINS))
    : 1;
  // Rows padded to 256 bytes, as a copy into a texture wants them.
  const strideBytes = Math.ceil((width * 16) / 256) * 256;
  const out = device.createBuffer({
    size: strideBytes * height,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
  });
  const counts = device.createBuffer({
    size: WORDS * THREADS * 4,
    usage: BUFFER.STORAGE,
  });
  const state = device.createBuffer({
    size: THREADS * 8,
    usage: BUFFER.STORAGE,
  });
  // Each band of rows fills the threads: parts of a row × rows × channels.
  const parts = Math.ceil(width / SEGMENT);
  const span = Math.ceil(width / parts);
  const band = Math.max(1, Math.floor(THREADS / (parts * 3)));
  // Pixels a run slides each histogram on: about the same work whatever
  // the radius, so no run keeps the GPU long.
  const length = Math.max(8, Math.round(RUN_COLUMNS / (2 * r + 1)));
  const pipeline = pipelineOf(device, 'rank histogram', HISTOGRAM);
  const uniforms: GPUBuffer[] = [];
  for (let go = 0; go < goes; go++) {
    for (let top = 0; top < height; top += band) {
      const rows = Math.min(band, height - top);
      for (let from = 0; from < span; from += length) {
        const numbers = new ArrayBuffer(48);
        const ints = new Int32Array(numbers);
        const uints = new Uint32Array(numbers);
        ints[0] = r;
        uints[1] = target;
        ints[2] = first + go * BINS;
        uints[3] = strideBytes / 4;
        uints[4] = top;
        uints[5] = rows;
        uints[6] = parts;
        uints[7] = go === 0 ? 1 : 0;
        uints[8] = from;
        uints[9] = length;
        const uniform = device.createBuffer({
          size: 48,
          usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
        });
        device.queue.writeBuffer(uniform, 0, numbers);
        uniforms.push(uniform);
        const encoder = device.createCommandEncoder({
          label: 'rank histogram',
        });
        const compute = encoder.beginComputePass();
        compute.setPipeline(pipeline);
        compute.setBindGroup(
          0,
          device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: picture.texture.createView() },
              { binding: 1, resource: { buffer: out } },
              { binding: 2, resource: { buffer: uniform } },
              { binding: 3, resource: { buffer: counts } },
              { binding: 4, resource: { buffer: state } },
            ],
          }),
        );
        compute.dispatchWorkgroups(Math.ceil((rows * parts * 3) / WORKGROUP));
        compute.end();
        device.queue.submit([encoder.finish()]);
      }
    }
  }
  const result = newPicture(device, width, height);
  const encoder = device.createCommandEncoder({ label: 'rank out' });
  encoder.copyBufferToTexture(
    { buffer: out, bytesPerRow: strideBytes, rowsPerImage: height },
    { texture: result.texture },
    [width, height],
  );
  device.queue.submit([encoder.finish()]);
  for (const uniform of uniforms) uniform.destroy();
  counts.destroy();
  state.destroy();
  out.destroy();
  return result;
}

/**
 * Each channel of `picture` the value of rank `rank` (0 the minimum, 0.5
 * the median, 1 the maximum) in the square `radius` pixels round each
 * pixel (at least 1, rounded), edges held; alpha kept. A new picture.
 */
export async function rankPicture(
  device: GPUDevice,
  picture: Picture,
  radius: number,
  rank: number,
): Promise<Picture> {
  const r = Math.max(1, Math.round(radius));
  const side = 2 * r + 1;
  const target = Math.min(side * side - 1, Math.floor(rank * side * side));
  if (target === 0 || target === side * side - 1) {
    const most = target === 0 ? 0 : 1;
    const across = runPixelPass(device, LINE, picture, {
      radius: r,
      across: 1,
      most,
    });
    const out = runPixelPass(device, LINE, across, {
      radius: r,
      across: 0,
      most,
    });
    closePicture(device, across);
    return out;
  }
  if (r <= SMALL) {
    return runPixelPass(device, PICKED, picture, { radius: r, goal: target });
  }
  return histogramRank(device, picture, r, target);
}
