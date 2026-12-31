import type { ExtrudeSettings } from '../../filters/extrude';
import { BUFFER } from '../../render/gpu/flags';
import { WGSL_F64, wgslDouble } from '../../render/gpu/math/f64';
import { WGSL_HASH } from '../../render/gpu/math/hash';
import { newPicture, type Picture } from '../../render/gpu/picture';
import type { ExtrudeTileBuffer } from './extrude-map';

/*
 * Worker only. Extrude's tiles (`filters/extrude.ts`'s `extrudeTiles`)
 * worked out on the GPU from the picture's floats: each tile's mean in
 * levels and how high it rises, as the CPU works them out in doubles
 * (`f64.ts`), so the map (`extrude-map.ts`) paints the same tiles in the
 * same order. A level is the float times 255 rounded to a float; a row of
 * a tile adds its levels left to right, then the tile adds its rows top
 * to bottom (`extrudeTileSums` in the bench is the same on the CPU). Small
 * tiles take a thread each; larger ones a workgroup, a thread a few rows.
 */

/** Tiles this wide or narrower take a thread each. */
const SMALL = 16;
/** Threads a large tile's rows are shared out to. */
const ROW_THREADS = 64;
/** The most rows a tile has (`blockSize`'s top). */
const MOST_ROWS = 255;

const WGSL = /* wgsl */ `
${WGSL_F64}
${WGSL_HASH}

struct Info {
  width: u32, height: u32, size: u32, columns: u32,
  rows: u32, level: u32, incomplete: u32, pad: u32,
  depth: vec2u, pad2: vec2u,
}

@group(0) @binding(0) var<uniform> info: Info;
@group(0) @binding(1) var picture: texture_2d<f32>;
// A tile: its height as a float, as a double (high word, low word), 1 if flat.
@group(0) @binding(2) var<storage, read_write> tiles: array<vec4u>;
// A tile's mean color over 255, as a Float32Array holds it.
@group(0) @binding(3) var means: texture_storage_2d<rgba32float, write>;

// The gray's share of each channel.
const GRAY = array<vec2u, 3>(${[0.299, 0.587, 0.114].map(wgslDouble).join(', ')});
const LEVELS = ${wgslDouble(255)};
const SCALE32 = ${wgslDouble(2 ** -32)};

// A sum a channel. Each step on it is a loop over the channels: a GPU in
// software compiles every call of the doubles' arithmetic in place.
alias Sum = array<vec2u, 3>;
const NOTHING = Sum(D_ZERO, D_ZERO, D_ZERO);

fn row_sum(x: u32, y: u32, w: u32) -> Sum {
  var s = NOTHING;
  for (var i = x; i < x + w; i++) {
    let c = textureLoad(picture, vec2u(i, y), 0).rgb * 255.0;
    for (var k = 0; k < 3; k++) { s[k] = d_add(s[k], d_of_f32(c[k])); }
  }
  return s;
}

fn add(a: Sum, b: Sum) -> Sum {
  var s = a;
  var more = b;
  for (var k = 0; k < 3; k++) { s[k] = d_add(s[k], more[k]); }
  return s;
}

// The tile's width and height, 0 if the edge cuts it and it is left flat.
fn extent(tile: vec2u) -> vec2u {
  let w = min(info.size, info.width - tile.x * info.size);
  let h = min(info.size, info.height - tile.y * info.size);
  if (info.incomplete == 1u && (w < info.size || h < info.size)) {
    return vec2u(0u);
  }
  return vec2u(w, h);
}

fn finish(tile: vec2u, extent: vec2u, sum: Sum) {
  let n = d_of_u32(extent.x * extent.y);
  var shades = GRAY;
  // The channels' means in levels, and their gray.
  var levels = array<vec2u, 4>(D_ZERO, D_ZERO, D_ZERO, D_ZERO);
  var sums = sum;
  for (var k = 0; k < 3; k++) {
    levels[k] = d_div(sums[k], n);
    levels[3] = d_add(levels[3], d_mul(shades[k], levels[k]));
  }
  // All over 255.
  for (var k = 0; k < 4; k++) { levels[k] = d_div(levels[k], LEVELS); }
  var share = levels[3];
  if (info.level == 0u) {
    share = d_mul(d_of_u32(hash_bits(tile.x, tile.y, 51u)), SCALE32);
  }
  let rise = d_mul(info.depth, share);
  tiles[tile.y * info.columns + tile.x] =
    vec4u(bitcast<u32>(f32_of_d(rise)), rise.x, rise.y, 0u);
  textureStore(means, tile, vec4f(
    f32_of_d(levels[0]), f32_of_d(levels[1]), f32_of_d(levels[2]), 0.0,
  ));
}

fn flat(tile: vec2u) {
  tiles[tile.y * info.columns + tile.x] = vec4u(0u, 0u, 0u, 1u);
  textureStore(means, tile, vec4f(0.0));
}

@compute @workgroup_size(8, 8)
fn small(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= info.columns || id.y >= info.rows) { return; }
  let e = extent(id.xy);
  if (e.x == 0u) { flat(id.xy); return; }
  let x = id.x * info.size;
  let y = id.y * info.size;
  var sum = NOTHING;
  for (var j = 0u; j < e.y; j++) { sum = add(sum, row_sum(x, y + j, e.x)); }
  finish(id.xy, e, sum);
}

var<workgroup> rowSums: array<Sum, ${MOST_ROWS}>;

@compute @workgroup_size(${ROW_THREADS})
fn large(
  @builtin(workgroup_id) group: vec3u,
  @builtin(local_invocation_index) thread: u32,
) {
  let tile = group.xy;
  let e = extent(tile);
  if (e.x == 0u) {
    if (thread == 0u) { flat(tile); }
    return;
  }
  for (var j = thread; j < e.y; j += ${ROW_THREADS}u) {
    rowSums[j] = row_sum(tile.x * info.size, tile.y * info.size + j, e.x);
  }
  workgroupBarrier();
  if (thread != 0u) { return; }
  var sum = rowSums[0];
  for (var j = 1u; j < e.y; j++) { sum = add(sum, rowSums[j]); }
  finish(tile, e, sum);
}
`;

type EntryPoint = 'small' | 'large';

const pipelines = new WeakMap<
  GPUDevice,
  Partial<Record<EntryPoint, GPUComputePipeline>>
>();

/** Either's pipeline, made when it is first used. */
function pipelineOf(device: GPUDevice, entryPoint: EntryPoint) {
  let made = pipelines.get(device);
  if (!made) {
    made = {};
    pipelines.set(device, made);
  }
  const label = `extrude tiles ${entryPoint}`;
  made[entryPoint] ??= device.createComputePipeline({
    label,
    layout: 'auto',
    compute: {
      module: device.createShaderModule({ label, code: WGSL }),
      entryPoint,
    },
  });
  return made[entryPoint];
}

/**
 * Extrude's tiles of `input`: how high each rises, in a storage buffer
 * the map reads (`tiles.buffer`, the caller destroys), and their means
 * over 255, a pixel a tile (`means`, the caller closes).
 */
export function extrudeTilesOnGpu(
  device: GPUDevice,
  input: Picture,
  settings: ExtrudeSettings,
): { tiles: ExtrudeTileBuffer; means: Picture } {
  const { width, height } = input;
  const size = Math.max(2, Math.round(settings.size));
  const columns = Math.ceil(width / size);
  const rows = Math.ceil(height / size);

  const info = new ArrayBuffer(48);
  new Uint32Array(info, 0, 8).set([
    width,
    height,
    size,
    columns,
    rows,
    settings.depthBy === 'level' ? 1 : 0,
    settings.maskIncomplete ? 1 : 0,
    0,
  ]);
  const depth = new Uint32Array(new Float64Array([settings.depth]).buffer);
  new Uint32Array(info, 32, 2).set([depth[1], depth[0]]);
  const infoBuffer = device.createBuffer({
    label: 'extrude tiles info',
    size: info.byteLength,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(infoBuffer, 0, info);
  const buffer = device.createBuffer({
    label: 'extrude map tiles',
    size: columns * rows * 16,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
  });
  const means = newPicture(device, columns, rows);

  const pipeline = pipelineOf(device, size <= SMALL ? 'small' : 'large');
  const encoder = device.createCommandEncoder({ label: 'extrude tiles' });
  const pass = encoder.beginComputePass({ label: 'extrude tiles' });
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: infoBuffer } },
        { binding: 1, resource: input.texture.createView() },
        { binding: 2, resource: { buffer } },
        { binding: 3, resource: means.texture.createView() },
      ],
    }),
  );
  if (size <= SMALL) {
    pass.dispatchWorkgroups(Math.ceil(columns / 8), Math.ceil(rows / 8));
  } else {
    pass.dispatchWorkgroups(columns, rows);
  }
  pass.end();
  device.queue.submit([encoder.finish()]);
  infoBuffer.destroy();
  return { tiles: { size, columns, rows, buffer }, means };
}
