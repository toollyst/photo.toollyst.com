import { boxRadii } from '../../../core/pixels/box-blur';
import { BUFFER } from '../flags';
import { closePicture, newPicture, type Picture } from '../picture';
import { f64Parts, WGSL_F64 } from './f64';

/*
 * Worker only. Box blurs as the CPU's `core/pixels/box-blur.ts` works them on
 * floats, to the bit: each window's sum kept exactly (integers: 64 bits
 * of whole, 32 of fraction, two's complement), and each mean that sum as
 * a double times the double 1 / (2r + 1), rounded to a float as a
 * `Float32Array` stores it (`f64.ts`). `blur.ts` rounds its means in
 * floats, which is as good for what is only seen; this is for what
 * decides by a mean: the Kuwahara filter's flattest box, a softened
 * light over a level. Bits of a value below 2⁻³² are not counted.
 */

const WORKGROUP = 64;

/**
 * Exact sums of four channels (`Sum`): 64 bits of whole and 32 of
 * fraction each, two's complement; `d_of_sum` one channel's as a double.
 */
export const WGSL_EXACT_SUM = /* wgsl */ `
${WGSL_F64}
// Four channels' sums: whole (high and low words) and fraction.
struct Sum { high: vec4i, low: vec4u, fraction: vec4u }

// A float as (high, low, fraction), worth it / 2^32 exactly, from its
// bits: v - floor(v) would round the fraction of a small negative value.
fn fixed_of(v: f32) -> vec3u {
  let bits = bitcast<u32>(v);
  let biased = (bits >> 23u) & 0xffu;
  if (biased == 0u) { return vec3u(0u); }
  let m = (bits & 0x7fffffu) | 0x800000u;
  // Worth m * 2^shift in units of 2^-32.
  let shift = i32(biased) - 118;
  var x: vec2u;
  if (shift >= 0) { x = u64_shl(vec2u(0u, m), u32(min(shift, 39))); }
  else { x = vec2u(0u, select(0u, m >> u32(-shift), shift > -32)); }
  if ((bits >> 31u) == 0u) { return vec3u(0u, x); }
  // Negated across the three words.
  let f = ~x.y + 1u;
  let l = ~x.x + select(0u, 1u, f == 0u);
  let h = ~0u + select(0u, 1u, l == 0u && f == 0u);
  return vec3u(h, l, f);
}
fn sum_of(v: vec4f) -> Sum {
  var out = Sum(vec4i(0), vec4u(0u), vec4u(0u));
  for (var c = 0; c < 4; c++) {
    let x = fixed_of(v[c]);
    out.high[c] = bitcast<i32>(x.x);
    out.low[c] = x.y;
    out.fraction[c] = x.z;
  }
  return out;
}
fn plus(a: Sum, b: Sum) -> Sum {
  let fraction = a.fraction + b.fraction;
  let c0 = select(vec4u(0u), vec4u(1u), fraction < a.fraction);
  let low1 = a.low + b.low;
  let c1 = select(vec4u(0u), vec4u(1u), low1 < a.low);
  let low = low1 + c0;
  let c2 = select(vec4u(0u), vec4u(1u), low < low1);
  return Sum(a.high + b.high + vec4i(c1 + c2), low, fraction);
}
fn minus(a: Sum, b: Sum) -> Sum {
  let fraction = a.fraction - b.fraction;
  let c0 = select(vec4u(0u), vec4u(1u), a.fraction < b.fraction);
  let low1 = a.low - b.low;
  let c1 = select(vec4u(0u), vec4u(1u), a.low < b.low);
  let low = low1 - c0;
  let c2 = select(vec4u(0u), vec4u(1u), low1 < c0);
  return Sum(a.high - b.high - vec4i(c1 + c2), low, fraction);
}

// One channel's sum (worth (high, low, fraction) / 2^32) as a double.
fn d_of_sum(high: i32, low: u32, fraction: u32) -> vec2u {
  let neg = high < 0;
  var h = u32(high);
  var l = low;
  var f = fraction;
  if (neg) {
    // Turned round: the three words negated together.
    f = ~f + 1u;
    let c0 = select(0u, 1u, f == 0u);
    l = ~l + c0;
    let c1 = select(0u, 1u, l == 0u && c0 == 1u);
    h = ~h + c1;
  }
  if (h == 0u) {
    let m = vec2u(l, f);
    if (u64_zero(m)) { return D_ZERO; }
    let lz = u64_clz(m);
    return d_round(neg, 31 - i32(lz), u64_shl(m, lz));
  }
  let lz = countLeadingZeros(h);
  // The top 64 bits, a 1 at the bottom for any below them.
  let top = u64_shl(vec2u(h, l), lz);
  let m = vec2u(top.x, top.y | select(f >> (32u - lz), 0u, lz == 0u));
  let lost = select(f, f << lz, lz < 32u) != 0u;
  return d_round(neg, 63 - i32(lz), vec2u(m.x, m.y | select(0u, 1u, lost)));
}

`;

const WGSL = /* wgsl */ `
${WGSL_EXACT_SUM}
struct Values {
  radius: u32,
  length: u32,
  lines: u32,
  horizontal: u32,
  piece: u32,
  channels: u32,
  scale: vec2u,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> values: Values;

fn at(line: u32, i: u32) -> vec2u {
  return select(vec2u(line, i), vec2u(i, line), values.horizontal == 1u);
}

fn mean_of(s: Sum, scale: vec2u) -> vec4f {
  var out = vec4f(0.0);
  for (var c = 0u; c < values.channels; c++) {
    out[c] = f32_of_d(d_mul(d_of_sum(s.high[c], s.low[c], s.fraction[c]), scale));
  }
  return out;
}

@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let line = id.x;
  let start = id.y * values.piece;
  if (line >= values.lines || start >= values.length) { return; }
  let r = i32(values.radius);
  let last = i32(values.length) - 1;
  let end = min(start + values.piece, values.length);
  var sum = Sum(vec4i(0), vec4u(0u), vec4u(0u));
  for (var k = i32(start) - r; k <= i32(start) + r; k++) {
    sum = plus(sum, sum_of(textureLoad(input, at(line, u32(clamp(k, 0, last))), 0)));
  }
  for (var i = i32(start); i < i32(end); i++) {
    textureStore(output, at(line, u32(i)), mean_of(sum, values.scale));
    let add = u32(min(i + r + 1, last));
    let drop = u32(max(i - r, 0));
    sum = minus(
      plus(sum, sum_of(textureLoad(input, at(line, add), 0))),
      sum_of(textureLoad(input, at(line, drop), 0)),
    );
  }
}
`;

const pipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

function pipelineOf(device: GPUDevice): GPUComputePipeline {
  let pipeline = pipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'exact box',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'exact box', code: WGSL }),
        entryPoint: 'main',
      },
    });
    pipelines.set(device, pipeline);
  }
  return pipeline;
}

function boxPass(
  device: GPUDevice,
  encoder: GPUCommandEncoder,
  input: Picture,
  output: Picture,
  radius: number,
  horizontal: boolean,
  channels: number,
  uniforms: GPUBuffer[],
) {
  const length = horizontal ? input.width : input.height;
  const lines = horizontal ? input.height : input.width;
  const piece = Math.min(length, Math.max(256, radius * 4));
  const [a, b, c, d] = f64Parts(1 / (radius * 2 + 1));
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
      channels,
      (a << 16) | b,
      ((c << 16) | d) >>> 0,
    ]),
  );
  uniforms.push(uniform);
  const pipeline = pipelineOf(device);
  const pass = encoder.beginComputePass({ label: 'exact box' });
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: input.texture.createView() },
        { binding: 1, resource: output.texture.createView() },
        { binding: 2, resource: { buffer: uniform } },
      ],
    }),
  );
  pass.dispatchWorkgroups(
    Math.ceil(lines / WORKGROUP),
    Math.ceil(length / piece),
  );
  pass.end();
}

/**
 * Box blurs one after another, each `radius` pixels round along rows
 * then columns, on the first `channels` of `picture` as they are (the
 * rest left 0); a new picture.
 */
function boxPasses(
  device: GPUDevice,
  picture: Picture,
  radii: readonly number[],
  channels: number,
): Picture {
  const { width, height } = picture;
  const across = newPicture(device, width, height);
  const out = newPicture(device, width, height);
  const encoder = device.createCommandEncoder({ label: 'exact boxes' });
  const uniforms: GPUBuffer[] = [];
  radii.forEach((radius, i) => {
    const from = i ? out : picture;
    boxPass(device, encoder, from, across, radius, true, channels, uniforms);
    boxPass(device, encoder, across, out, radius, false, channels, uniforms);
  });
  device.queue.submit([encoder.finish()]);
  for (const uniform of uniforms) uniform.destroy();
  closePicture(device, across);
  return out;
}

/**
 * Each value the mean of the box `radius` pixels round it, edges held,
 * to the bit as `boxMean` gives it on floats; under 1 the picture itself.
 */
export function exactBoxMean(
  device: GPUDevice,
  picture: Picture,
  radius: number,
  channels = 4,
): Picture {
  if (radius < 1) return picture;
  return boxPasses(device, picture, [radius], channels);
}

/**
 * `picture`'s values blurred like a Gaussian with `sigma` pixels, to the
 * bit as `boxBlur` blurs floats; below 0.3 the picture itself.
 */
export function exactBoxBlur(
  device: GPUDevice,
  picture: Picture,
  sigma: number,
  channels = 4,
): Picture {
  const radii = boxRadii(sigma);
  if (!radii.length) return picture;
  return boxPasses(device, picture, radii, channels);
}
