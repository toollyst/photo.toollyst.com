import { BUFFER } from '../flags';
import { newPicture, type Picture } from '../picture';

/*
 * Worker only. Each pixel's distance, in pixels, to the nearest pixel at
 * least half opaque (alpha ≥ 0.5, or another `least`), exact, and which
 * that is, as `style/alpha.ts`'s `distanceToShape` and `grow` work it out
 * on the CPU: down each column to the
 * nearest such pixel in it, then along each row by the lower envelope of
 * parabolas (Felzenszwalb and Huttenlocher), one thread a line. What grows
 * or shrinks a shape by a radius (a stroke, a glow's spread), fades by
 * distance (a precise glow) or raises a chisel bevel starts from it.
 */

/** Squared distance where no pixel of the shape is in reach. */
const FAR = '1e20';

const LINE = 64;

const COLUMNS = /* wgsl */ `
struct Size { width: u32, height: u32, least: f32 }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> columns: array<f32>;
@group(0) @binding(2) var<uniform> size: Size;

@compute @workgroup_size(${LINE})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = id.x;
  if (x >= size.width) { return; }
  // Down the column, then up: the row of the nearest pixel of the shape
  // either way, -1 for none.
  var last = -1.0;
  for (var y = 0u; y < size.height; y++) {
    if (textureLoad(input, vec2u(x, y), 0).a >= size.least) { last = f32(y); }
    columns[y * size.width + x] = last;
  }
  last = -1.0;
  for (var k = 0u; k < size.height; k++) {
    let y = size.height - 1u - k;
    if (textureLoad(input, vec2u(x, y), 0).a >= size.least) { last = f32(y); }
    let at = y * size.width + x;
    let above = columns[at];
    if (last >= 0.0 && (above < 0.0 || last - f32(y) < f32(y) - above)) {
      columns[at] = last;
    }
  }
}
`;

const ROWS = /* wgsl */ `
struct Size { width: u32, height: u32 }
@group(0) @binding(0) var<storage, read> columns: array<f32>;
@group(0) @binding(1) var<storage, read_write> hull: array<u32>;
@group(0) @binding(2) var<storage, read_write> bounds: array<f32>;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var<uniform> size: Size;

/** The squared distance down the column to the nearest in it. */
fn down(at: u32, y: u32) -> f32 {
  let d = columns[at] - f32(y);
  return select(d * d, ${FAR}, columns[at] < 0.0);
}

@compute @workgroup_size(${LINE})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let y = id.x;
  if (y >= size.height) { return; }
  let n = size.width;
  let row = y * n;
  // This row's share of the scratch: the parabolas kept and where each
  // takes over.
  let v = y * n;
  let z = y * (n + 1u);
  var k = 0u;
  hull[v] = 0u;
  bounds[z] = -${FAR};
  bounds[z + 1u] = ${FAR};
  for (var q = 1u; q < n; q++) {
    let fq = down(row + q, y) + f32(q * q);
    var s = 0.0;
    // Drops the parabolas this one hides; the first one's bound is -FAR.
    loop {
      let p = hull[v + k];
      s = (fq - (down(row + p, y) + f32(p * p))) / (2.0 * f32(q) - 2.0 * f32(p));
      if (s > bounds[z + k] || k == 0u) { break; }
      k--;
    }
    k++;
    hull[v + k] = q;
    bounds[z + k] = s;
    bounds[z + k + 1u] = ${FAR};
  }
  k = 0u;
  for (var q = 0u; q < n; q++) {
    while (bounds[z + k + 1u] < f32(q)) { k++; }
    let p = hull[v + k];
    let d = (f32(q) - f32(p)) * (f32(q) - f32(p)) + down(row + p, y);
    textureStore(output, vec2u(q, y), vec4f(sqrt(d), f32(p), columns[row + p], 1.0));
  }
}
`;

const pipelines = new WeakMap<
  GPUDevice,
  { columns: GPUComputePipeline; rows: GPUComputePipeline }
>();

function pipelinesOf(device: GPUDevice) {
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
      columns: pipeline('distance columns', COLUMNS),
      rows: pipeline('distance rows', ROWS),
    };
    pipelines.set(device, made);
  }
  return made;
}

/**
 * A new picture the size of `picture`, its red each pixel's distance in
 * pixels to the nearest pixel of `picture` at least half opaque: 0 on
 * them, about 1e10 when there are none; its green and blue where that
 * pixel is (x, y). `least`: another alpha than half. `picture` is left to
 * the caller.
 */
export function distancePicture(
  device: GPUDevice,
  picture: Picture,
  least = 0.5,
): Picture {
  const { width, height } = picture;
  const { columns: columnPass, rows: rowPass } = pipelinesOf(device);
  const output = newPicture(device, width, height);
  const storage = (bytes: number) =>
    device.createBuffer({ size: Math.max(16, bytes), usage: BUFFER.STORAGE });
  const columns = storage(width * height * 4);
  const hull = storage(width * height * 4);
  const bounds = storage(height * (width + 1) * 4);
  const size = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(size, 0, new Uint32Array([width, height, 0, 0]));
  device.queue.writeBuffer(size, 8, new Float32Array([least]));
  const encoder = device.createCommandEncoder({ label: 'distance' });
  const down = encoder.beginComputePass({ label: 'distance columns' });
  down.setPipeline(columnPass);
  down.setBindGroup(
    0,
    device.createBindGroup({
      layout: columnPass.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: { buffer: columns } },
        { binding: 2, resource: { buffer: size } },
      ],
    }),
  );
  down.dispatchWorkgroups(Math.ceil(width / LINE));
  down.end();
  const across = encoder.beginComputePass({ label: 'distance rows' });
  across.setPipeline(rowPass);
  across.setBindGroup(
    0,
    device.createBindGroup({
      layout: rowPass.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: columns } },
        { binding: 1, resource: { buffer: hull } },
        { binding: 2, resource: { buffer: bounds } },
        { binding: 3, resource: output.texture.createView() },
        { binding: 4, resource: { buffer: size } },
      ],
    }),
  );
  across.dispatchWorkgroups(Math.ceil(height / LINE));
  across.end();
  device.queue.submit([encoder.finish()]);
  for (const buffer of [columns, hull, bounds, size]) buffer.destroy();
  return output;
}
