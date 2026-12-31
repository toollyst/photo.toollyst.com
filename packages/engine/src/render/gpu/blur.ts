import { blurPlan, CELL, type Cells, type RunBlur } from '../../core/cells';
import { boxSizesFor } from '../../core/pixels/box-blur';
import { BUFFER } from './flags';
import { computePipeline, type PixelPass, runPixelPass } from './pass';
import { closePicture, newPicture, type Picture } from './picture';

/*
 * Worker only. A Gaussian-like blur on the GPU (`render/blur.ts` does it in
 * 8 bits): the same three box blurs (`boxSizesFor`), at full size and in
 * floats, on premultiplied color so a see-through edge does not bleed its
 * hidden color. Each piece of a line is summed as it goes, so the cost
 * hardly grows with the radius.
 */

const WORKGROUP = CELL;

const WGSL = /* wgsl */ `
struct Values {
  radius: u32,
  length: u32,
  lines: u32,
  horizontal: u32,
  piece: u32,
  // 1: past the line's ends is nothing (an SVG blur), not its end held.
  clear: u32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> values: Values;

fn at(line: u32, i: u32) -> vec2u {
  return select(vec2u(line, i), vec2u(i, line), values.horizontal == 1u);
}

// A sum kept exactly, per channel: 32 bits of whole and 32 of fraction,
// two's complement across (hi, lo). A value added and later taken off
// leaves nothing behind, so the window's sum never drifts as it slides:
// a small sum far along a line past large ones keeps its precision (a
// soft edge's last traces, Decontaminate Colors' far colors). Integers,
// because a compiler may rearrange float arithmetic that would keep it.
struct Exact {
  hi: vec4i,
  lo: vec4u,
}
const FRACTION = 4294967296.0;
fn exact_of(v: vec4f) -> Exact {
  let whole = floor(v);
  return Exact(vec4i(whole), vec4u((v - whole) * FRACTION));
}
fn plus(a: Exact, b: Exact) -> Exact {
  let lo = a.lo + b.lo;
  return Exact(a.hi + b.hi + select(vec4i(0), vec4i(1), lo < a.lo), lo);
}
fn minus(a: Exact, b: Exact) -> Exact {
  let lo = a.lo - b.lo;
  return Exact(a.hi - b.hi - select(vec4i(0), vec4i(1), a.lo < b.lo), lo);
}
fn float_of(a: Exact) -> vec4f {
  // A negative sum is turned round first, so a small one keeps its precision.
  let negative = a.hi < vec4i(0);
  let hi = select(a.hi, ~a.hi + select(vec4i(0), vec4i(1), a.lo == vec4u(0u)), negative);
  let lo = select(a.lo, ~a.lo + vec4u(1u), negative);
  let size = vec4f(hi) + vec4f(lo) / FRACTION;
  return select(size, -size, negative);
}

// The value at k along a line: past its ends the end held, or nothing.
fn value_at(line: u32, k: i32, last: i32) -> vec4f {
  if (values.clear == 1u && (k < 0 || k > last)) { return vec4f(0.0); }
  return textureLoad(input, at(line, u32(clamp(k, 0, last))), 0);
}

// One thread a piece of a line: the sum over the window at the piece's
// start, then slid along it.
fn blur(line: u32, start: u32, end: u32) {
  if (line >= values.lines || start >= values.length) { return; }
  let r = i32(values.radius);
  let last = i32(values.length) - 1;
  let scale = 1.0 / f32(r * 2 + 1);
  var sum = Exact(vec4i(0), vec4u(0u));
  for (var k = i32(start) - r; k <= i32(start) + r; k++) {
    sum = plus(sum, exact_of(value_at(line, k, last)));
  }
  for (var i = i32(start); i < i32(end); i++) {
    textureStore(output, at(line, u32(i)), float_of(sum) * scale);
    sum = minus(
      plus(sum, exact_of(value_at(line, i + r + 1, last))),
      exact_of(value_at(line, i - r, last)),
    );
  }
}
`;

/** Whole lines, a thread a piece of each. */
const LINES = /* wgsl */ `
${WGSL}
@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let start = id.y * values.piece;
  blur(id.x, start, min(start + values.piece, values.length));
}
`;

/** The runs it is given alone (`core/cells.ts`), a workgroup each: its first line, its start and its end. */
const RUNS = /* wgsl */ `
${WGSL}
@group(0) @binding(3) var<storage, read> runs: array<vec4u>;
@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(local_invocation_index) i: u32,
  @builtin(workgroup_id) group: vec3u,
) {
  let run = runs[group.x];
  blur(run.x + i, run.y, run.z);
}
`;

const PREMULTIPLY: PixelPass = {
  name: 'premultiply',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(color.rgb * color.a, color.a); }
`,
};

/** Premultiplied color made straight; nothing where nothing shows. */
export const UNPREMULTIPLY: PixelPass = {
  name: 'unpremultiply',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (color.a <= 0.0) { return vec4f(0.0); }
  return vec4f(color.rgb / color.a, color.a);
}
`,
};

/**
 * How long a line's piece is: long enough that summing the window at its
 * start costs little next to sliding it, short enough that there are many
 * to keep the GPU busy.
 */
export const pieceOf = (length: number, radius: number) =>
  Math.min(length, Math.max(256, radius * 4));

/** One box blur `radius` pixels round, along rows or columns, into `output`; in the `runs` given alone. */
function boxPass(
  device: GPUDevice,
  encoder: GPUCommandEncoder,
  input: Picture,
  output: Picture,
  radius: number,
  horizontal: boolean,
  uniforms: GPUBuffer[],
  clear = false,
  runs?: RunBlur['runs'],
) {
  const length = horizontal ? input.width : input.height;
  const lines = horizontal ? input.height : input.width;
  const piece = pieceOf(length, radius);
  const uniform = device.createBuffer({
    size: 32,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(
    uniform,
    0,
    new Uint32Array([
      radius,
      length,
      lines,
      horizontal ? 1 : 0,
      piece,
      clear ? 1 : 0,
      0,
      0,
    ]),
  );
  uniforms.push(uniform);
  const list = runs
    ? device.createBuffer({
        size: runs.length * 16,
        usage: BUFFER.STORAGE | BUFFER.COPY_DST,
      })
    : null;
  if (runs && list) {
    device.queue.writeBuffer(
      list,
      0,
      new Uint32Array(runs.flatMap((run) => [...run, 0])),
    );
    uniforms.push(list);
  }
  const label = runs ? 'box blur in runs' : 'box blur';
  const pipeline = computePipeline(device, label, runs ? RUNS : LINES);
  const pass = encoder.beginComputePass({ label });
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: input.texture.createView() },
        { binding: 1, resource: output.texture.createView() },
        { binding: 2, resource: { buffer: uniform } },
        ...(list ? [{ binding: 3, resource: { buffer: list } }] : []),
      ],
    }),
  );
  if (runs) pass.dispatchWorkgroups(runs.length);
  else {
    pass.dispatchWorkgroups(
      Math.ceil(lines / WORKGROUP),
      Math.ceil(length / piece),
    );
  }
  pass.end();
}

/**
 * The most pixels one submit blurs, about 50 ms of a small GPU's time: a
 * large picture is asked for pass by pass, so whatever else is drawn does
 * not wait for all of them (docs/build/items/E-21.md).
 */
const MOST_PIXELS = 25e6;

/**
 * Box blurs one after another, each `radius` pixels round along rows then
 * columns, on `picture`'s values as they are; a new picture.
 */
function boxPasses(
  device: GPUDevice,
  picture: Picture,
  radii: readonly number[],
): Picture {
  const { width, height } = picture;
  const across = newPicture(device, width, height);
  const out = newPicture(device, width, height);
  const passes = radii.flatMap((radius, i) => [
    { from: i ? out : picture, to: across, radius, horizontal: true },
    { from: across, to: out, radius, horizontal: false },
  ]);
  const together = Math.max(1, Math.floor(MOST_PIXELS / (width * height)));
  const uniforms: GPUBuffer[] = [];
  for (let i = 0; i < passes.length; i += together) {
    const encoder = device.createCommandEncoder({ label: 'box blurs' });
    for (const { from, to, radius, horizontal } of passes.slice(
      i,
      i + together,
    )) {
      boxPass(device, encoder, from, to, radius, horizontal, uniforms);
    }
    device.queue.submit([encoder.finish()]);
  }
  for (const uniform of uniforms) uniform.destroy();
  closePicture(device, across);
  return out;
}

/** How far round the three box blurs that make a Gaussian of `sigma` each read. */
const boxRadii = (sigma: number) =>
  boxSizesFor(sigma).map((size) => Math.max(0, (size - 1) / 2));

/**
 * `picture`'s values blurred like a Gaussian of `sx` pixels across and
 * `sy` down, each as three box blurs (`boxSizesFor`; an axis below 0.3 is
 * left), all across first, then down; past the picture's edges is
 * nothing, so its edge fades as an SVG filter's blur does
 * (`filters/svg-filter.ts`'s `gaussian`). Every channel as it is; a new
 * picture, or `picture` itself when neither axis blurs.
 */
export function clearEdgeBlurPicture(
  device: GPUDevice,
  picture: Picture,
  sx: number,
  sy: number,
): Picture {
  const radii = (sigma: number) => (sigma < 0.3 ? [] : boxRadii(sigma));
  const passes = [
    ...radii(sx).map((radius) => ({ radius, horizontal: true })),
    ...radii(sy).map((radius) => ({ radius, horizontal: false })),
  ];
  if (!passes.length) return picture;
  const { width, height } = picture;
  const pictures = [newPicture(device, width, height)];
  if (passes.length > 1) pictures.push(newPicture(device, width, height));
  const encoder = device.createCommandEncoder({ label: 'clear-edged blur' });
  const uniforms: GPUBuffer[] = [];
  let from = picture;
  passes.forEach(({ radius, horizontal }, i) => {
    const to = pictures[i % pictures.length];
    boxPass(device, encoder, from, to, radius, horizontal, uniforms, true);
    from = to;
  });
  device.queue.submit([encoder.finish()]);
  for (const uniform of uniforms) uniform.destroy();
  for (const each of pictures) if (each !== from) closePicture(device, each);
  return from;
}

/**
 * Each value the mean of the box `radius` pixels round it, edges held
 * (`core/pixels/box-blur.ts`'s `boxMean`), every channel as it is: planes of
 * numbers (a guided filter's means). Under 1 the picture itself.
 */
export function boxMeanPicture(
  device: GPUDevice,
  picture: Picture,
  radius: number,
): Picture {
  if (radius < 1) return picture;
  return boxPasses(device, picture, [Math.round(radius)]);
}

/**
 * How far a Gaussian of `sigma` pixels (`blurPicture`, `boxBlurPicture`)
 * reads round each pixel: its three boxes' radii together, 0 below 0.3.
 */
export const gaussianReach = (sigma: number): number =>
  sigma < 0.3
    ? 0
    : boxSizesFor(sigma).reduce(
        (sum, size) => sum + Math.ceil(Math.max(0, (size - 1) / 2)),
        0,
      );

/**
 * `picture`'s values blurred like a Gaussian with `sigma` pixels, every
 * channel as it is (`boxBlur` on floats): planes of numbers, a mask, a
 * difference. Below 0.3 the picture itself.
 */
export function boxBlurPicture(
  device: GPUDevice,
  picture: Picture,
  sigma: number,
): Picture {
  if (sigma < 0.3) return picture;
  return boxPasses(device, picture, boxRadii(sigma));
}

/**
 * What `boxBlurPicture` with `sigma` (0.3 or more) takes to work out only
 * the cells `asked` of a `width` × `height` picture: its blurs, for
 * `boxBlurCells`, and the cells of the picture they read.
 */
export const cellsBlurPlan = (
  asked: Cells,
  width: number,
  height: number,
  sigma: number,
) => blurPlan(asked, width, height, boxRadii(sigma), pieceOf);

/**
 * `boxBlurPicture` in the cells it was planned for alone (`cellsBlurPlan`),
 * the same bits there: every sum is exact, wherever it begins. Elsewhere
 * the new picture holds anything.
 */
export function boxBlurCells(
  device: GPUDevice,
  picture: Picture,
  blurs: readonly RunBlur[],
): Picture {
  const { width, height } = picture;
  const across = newPicture(device, width, height);
  const out = newPicture(device, width, height);
  const encoder = device.createCommandEncoder({ label: 'box blurs in runs' });
  const buffers: GPUBuffer[] = [];
  blurs.forEach(({ radius, horizontal, runs }, i) => {
    const from = horizontal ? (i ? out : picture) : across;
    const to = horizontal ? across : out;
    boxPass(
      device,
      encoder,
      from,
      to,
      radius,
      horizontal,
      buffers,
      false,
      runs,
    );
  });
  device.queue.submit([encoder.finish()]);
  for (const buffer of buffers) buffer.destroy();
  closePicture(device, across);
  return out;
}

/**
 * `change` done on `picture`'s color premultiplied by its alpha, so a
 * see-through pixel counts for as much as shows of it; straight color
 * after. `picture` is left to the caller.
 */
export function premultiplied(
  device: GPUDevice,
  picture: Picture,
  change: (colors: Picture) => Picture,
): Picture {
  const colors = runPixelPass(device, PREMULTIPLY, picture, {});
  const changed = change(colors);
  if (changed !== colors) closePicture(device, colors);
  const out = runPixelPass(device, UNPREMULTIPLY, changed, {});
  closePicture(device, changed);
  return out;
}

/**
 * `picture` blurred like a Gaussian with `sigma` pixels, as a new picture;
 * below 0.3 it is returned as it is. `picture` is left to the caller.
 */
export function blurPicture(
  device: GPUDevice,
  picture: Picture,
  sigma: number,
): Picture {
  if (sigma < 0.3) return picture;
  return premultiplied(device, picture, (colors) =>
    boxBlurPicture(device, colors, sigma),
  );
}
