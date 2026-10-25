import { BUFFER } from '../../render/gpu/flags';
import type { Picture, PictureBox } from '../../render/gpu/picture';

/*
 * Worker only. The collage's two passes, written straight into its
 * picture: the background where no cell is, and each cell's photo (or
 * placeholder) through its shape over what is under it, in floats. The
 * same arithmetic as `frame.ts`'s background (a color past the canvas)
 * and `blend.ts`'s Normal overlay through a mask, without the copies in
 * between: no window of the picture, no mixed picture copied back. The
 * shapes are the canvas's coverage, kept in 8 bits as the canvas holds
 * them.
 */

/** The most cells a collage has (a 3 × 3 grid; a joined line of every photo). */
export const MOST_CELLS = 9;

const WORKGROUP = 16;

/** A straight color over clear, as `frame.ts` puts its background past the picture. */
const WGSL_FRAMED = /* wgsl */ `
fn framed(c: vec4f) -> vec4f {
  let top = vec4f(0.0);
  let below = c.a * (1.0 - top.a);
  let a = top.a + below;
  var rgb = vec3f(0.0);
  if (a > 0.0) {
    rgb = (top.rgb * top.a + c.rgb * below) / a;
  }
  return vec4f(rgb, a);
}
`;

const BACKGROUND_WGSL = /* wgsl */ `
struct Values {
  width: u32,
  height: u32,
  // How many of \`cells\` are skipped: each written by its own pass.
  count: u32,
  pad: u32,
  color: vec4f,
  cells: array<vec4u, ${MOST_CELLS}>,
}
@group(0) @binding(0) var<uniform> values: Values;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
${WGSL_FRAMED}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= values.width || id.y >= values.height) { return; }
  for (var k = 0u; k < values.count; k++) {
    let cell = values.cells[k];
    if (id.x >= cell.x && id.y >= cell.y && id.x - cell.x < cell.z && id.y - cell.y < cell.w) {
      return;
    }
  }
  textureStore(output, id.xy, framed(values.color));
}
`;

const CELL_WGSL = /* wgsl */ `
struct Values {
  // The cell's pixels in the collage: corner and size.
  region: vec4u,
  // 1: the top is \`color\` (an empty spot), else the \`top\` picture.
  solid: u32,
  // 1: what is under is the \`below\` picture, else \`background\`.
  given: u32,
  pad0: u32,
  pad1: u32,
  background: vec4f,
  color: vec4f,
}
@group(0) @binding(0) var<uniform> values: Values;
@group(0) @binding(1) var top: texture_2d<f32>;
@group(0) @binding(2) var below: texture_2d<f32>;
@group(0) @binding(3) var shapes: texture_2d<f32>;
@group(0) @binding(4) var output: texture_storage_2d<rgba32float, write>;
${WGSL_FRAMED}

// blend.ts's \`over\` for Normal: the source (alpha as) over the backdrop.
fn over(b: vec4f, s: vec4f, alpha: f32) -> vec4f {
  let sa = s.a * alpha;
  let cs = (1.0 - b.a) * s.rgb + b.a * s.rgb;
  let a = sa + b.a * (1.0 - sa);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((sa * cs + b.a * b.rgb * (1.0 - sa)) / a, a);
}

// blend.ts's \`faded\`: below × (1 − k) + top × k, in premultiplied color.
fn faded(b: vec4f, t: vec4f, k: f32) -> vec4f {
  let a = b.a * (1.0 - k) + t.a * k;
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((b.rgb * b.a * (1.0 - k) + t.rgb * t.a * k) / a, a);
}

@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= values.region.z || id.y >= values.region.w) { return; }
  let at = values.region.xy + id.xy;
  var b = framed(values.background);
  if (values.given == 1u) { b = textureLoad(below, id.xy, 0); }
  var s = framed(values.color);
  if (values.solid == 0u) { s = textureLoad(top, id.xy, 0); }
  let k = textureLoad(shapes, at, 0).a * 1.0;
  textureStore(output, at, faded(b, over(b, s, 1.0), k));
}
`;

type Pipelines = { background: GPUComputePipeline; cell: GPUComputePipeline };

const pipelines = new WeakMap<GPUDevice, Pipelines>();

function pipelinesOf(device: GPUDevice): Pipelines {
  let made = pipelines.get(device);
  if (!made) {
    const pipeline = (label: string, code: string) =>
      device.createComputePipeline({
        label,
        layout: 'auto',
        compute: {
          module: device.createShaderModule({ label, code }),
          entryPoint: 'main',
        },
      });
    made = {
      background: pipeline('collage: background', BACKGROUND_WGSL),
      cell: pipeline('collage: cell', CELL_WGSL),
    };
    pipelines.set(device, made);
  }
  return made;
}

function run(
  device: GPUDevice,
  pipeline: GPUComputePipeline,
  numbers: ArrayBuffer,
  entries: GPUBindGroupEntry[],
  width: number,
  height: number,
) {
  const uniform = device.createBuffer({
    size: numbers.byteLength,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(uniform, 0, numbers);
  const encoder = device.createCommandEncoder({ label: pipeline.label });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniform } }, ...entries],
    }),
  );
  pass.dispatchWorkgroups(
    Math.ceil(width / WORKGROUP),
    Math.ceil(height / WORKGROUP),
  );
  pass.end();
  device.queue.submit([encoder.finish()]);
  uniform.destroy();
}

/**
 * `color` (straight RGBA, 0–1) over all of `out` but `skipped` (at most
 * `MOST_CELLS`, each written by its own `mixCell`).
 */
export function fillBackground(
  device: GPUDevice,
  out: Picture,
  color: readonly [number, number, number, number],
  skipped: PictureBox[],
) {
  const numbers = new ArrayBuffer(32 + 16 * MOST_CELLS);
  new Uint32Array(numbers, 0, 3).set([out.width, out.height, skipped.length]);
  new Float32Array(numbers, 16, 4).set(color);
  const cells = new Uint32Array(numbers, 32, 4 * MOST_CELLS);
  skipped.forEach(({ x, y, width, height }, k) => {
    cells.set([x, y, width, height], k * 4);
  });
  run(
    device,
    pipelinesOf(device).background,
    numbers,
    [{ binding: 1, resource: out.texture.createView() }],
    out.width,
    out.height,
  );
}

export type CellMix = {
  /** The cell's pixels in `out`. */
  region: PictureBox;
  /** The photo drawn to the region's size, or a color (straight RGBA) for an empty spot. */
  top: Picture | readonly [number, number, number, number];
  /** What is under the region (its size), or null where it is only the background. */
  below: Picture | null;
  background: readonly [number, number, number, number];
};

/**
 * One cell over what is under it in `out`, through its shape: `shapes`
 * (the collage's size) holds its coverage in its region.
 */
export function mixCell(
  device: GPUDevice,
  out: Picture,
  shapes: GPUTexture,
  { region, top, below, background }: CellMix,
) {
  const solid = !('texture' in top);
  const numbers = new ArrayBuffer(64);
  new Uint32Array(numbers, 0, 6).set([
    region.x,
    region.y,
    region.width,
    region.height,
    solid ? 1 : 0,
    below ? 1 : 0,
  ]);
  new Float32Array(numbers, 32, 4).set(background);
  if (solid) new Float32Array(numbers, 48, 4).set(top);
  // A slot not read takes the shapes: any picture fills it.
  const shapesView = shapes.createView();
  run(
    device,
    pipelinesOf(device).cell,
    numbers,
    [
      { binding: 1, resource: solid ? shapesView : top.texture.createView() },
      {
        binding: 2,
        resource: below ? below.texture.createView() : shapesView,
      },
      { binding: 3, resource: shapesView },
      { binding: 4, resource: out.texture.createView() },
    ],
    region.width,
    region.height,
  );
}
