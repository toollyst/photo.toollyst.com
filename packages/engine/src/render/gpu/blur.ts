import { boxSizesFor } from '../../core/box-blur';
import { BUFFER } from './flags';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, newPicture, type Picture } from './picture';

/*
 * Worker only. A Gaussian-like blur on the GPU (`render/blur.ts` does it in
 * 8 bits): the same three box blurs (`boxSizesFor`), at full size and in
 * floats, on premultiplied color so a see-through edge does not bleed its
 * hidden color. Each piece of a line is summed as it goes, so the cost
 * hardly grows with the radius.
 */

const WORKGROUP = 64;

const WGSL = /* wgsl */ `
struct Values {
  radius: u32,
  length: u32,
  lines: u32,
  horizontal: u32,
  piece: u32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> values: Values;

fn at(line: u32, i: u32) -> vec2u {
  return select(vec2u(line, i), vec2u(i, line), values.horizontal == 1u);
}

// One thread a piece of a line: the sum over the window at the piece's
// start, then slid along it.
@compute @workgroup_size(${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let line = id.x;
  let start = id.y * values.piece;
  if (line >= values.lines || start >= values.length) { return; }
  let r = i32(values.radius);
  let last = i32(values.length) - 1;
  let end = min(start + values.piece, values.length);
  let scale = 1.0 / f32(r * 2 + 1);
  var sum = vec4f(0.0);
  for (var k = i32(start) - r; k <= i32(start) + r; k++) {
    sum += textureLoad(input, at(line, u32(clamp(k, 0, last))), 0);
  }
  for (var i = i32(start); i < i32(end); i++) {
    textureStore(output, at(line, u32(i)), sum * scale);
    let add = u32(min(i + r + 1, last));
    let drop = u32(max(i - r, 0));
    sum += textureLoad(input, at(line, add), 0) - textureLoad(input, at(line, drop), 0);
  }
}
`;

const PREMULTIPLY: PixelPass = {
  name: 'premultiply',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(color.rgb * color.a, color.a); }
`,
};

const UNPREMULTIPLY: PixelPass = {
  name: 'unpremultiply',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (color.a <= 0.0) { return vec4f(0.0); }
  return vec4f(color.rgb / color.a, color.a);
}
`,
};

const pipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

function pipelineOf(device: GPUDevice): GPUComputePipeline {
  let pipeline = pipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'box blur',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'box blur', code: WGSL }),
        entryPoint: 'main',
      },
    });
    pipelines.set(device, pipeline);
  }
  return pipeline;
}

/** One box blur `radius` pixels round, along rows or columns, into `output`. */
function boxPass(
  device: GPUDevice,
  encoder: GPUCommandEncoder,
  input: Picture,
  output: Picture,
  radius: number,
  horizontal: boolean,
  uniforms: GPUBuffer[],
) {
  const length = horizontal ? input.width : input.height;
  const lines = horizontal ? input.height : input.width;
  // Pieces long enough that summing the window at each start costs little
  // next to sliding it, and many enough to keep the GPU busy.
  const piece = Math.min(length, Math.max(256, radius * 4));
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
      0,
      0,
      0,
    ]),
  );
  uniforms.push(uniform);
  const pipeline = pipelineOf(device);
  const pass = encoder.beginComputePass({ label: 'box blur' });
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
 * `picture` blurred like a Gaussian with `sigma` pixels, as a new picture;
 * below 0.3 it is returned as it is. `picture` is left to the caller.
 */
export function blurPicture(
  device: GPUDevice,
  picture: Picture,
  sigma: number,
): Picture {
  if (sigma < 0.3) return picture;
  const { width, height } = picture;
  let current = runPixelPass(device, PREMULTIPLY, picture, {});
  let spare = newPicture(device, width, height);
  const encoder = device.createCommandEncoder({ label: 'blur' });
  const uniforms: GPUBuffer[] = [];
  for (const size of boxSizesFor(sigma)) {
    const radius = Math.max(0, (size - 1) / 2);
    boxPass(device, encoder, current, spare, radius, true, uniforms);
    boxPass(device, encoder, spare, current, radius, false, uniforms);
  }
  device.queue.submit([encoder.finish()]);
  for (const uniform of uniforms) uniform.destroy();
  closePicture(device, spare);
  spare = current;
  current = runPixelPass(device, UNPREMULTIPLY, spare, {});
  closePicture(device, spare);
  return current;
}
