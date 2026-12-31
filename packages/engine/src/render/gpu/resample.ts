import { isDistorted, pictureMap, warpCells } from '../../core/place/placement';
import type { Placement, Rect, Size } from '../../core/types';
import { meshGrid } from '../distort';
import { BUFFER, TEXTURE } from './flags';
import {
  CORNER_FLOATS,
  cellRecords,
  deepestLevel,
  hullTriangles,
  meshCorners,
  RECORD_FLOATS,
} from './paint/mesh';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, newPicture, type Picture } from './picture';

/*
 * Worker only. A picture drawn into another through a mesh on the GPU:
 * moved, scaled, turned, slanted, flipped, bent by perspective or a warp
 * (`render/placed.ts` and `render/distort.ts` do it in 8 bits). The same
 * drawing as `render/resample.ts`'s `drawMesh`, in floats: the picture
 * premultiplied in halves (a mip chain, each half's sides rounded up),
 * each triangle read at the half that matches how much it shrinks the
 * picture, blending the two nearest (trilinear), clear outside the
 * picture so its edges soften over a pixel. Where a moved picture is not
 * shrunk it is read bicubically (Catmull-Rom), as a canvas's high-quality
 * drawing enlarges. Layers that move or bend their pixels share it.
 *
 * The picture itself is read from its texture, premultiplied as it is
 * read; only the halves a triangle reads are built, in one buffer (none
 * when nothing shrinks). A mesh's triangles keep the first drawn by a
 * depth test; one cell's (a picture moved, scaled, turned, slanted or
 * flipped) are drawn once over their hull, each pixel taking the first of
 * the cell's triangles it is in, the same choice without the depth test.
 */

/** How a picture is read where it is not shrunk. */
export type Resampling = 'bilinear' | 'bicubic';

/** The most halves kept, as `mipLevels`. */
const MOST_LEVELS = 14;

/** Each half's place in the chain (in pixels) and size: its sides rounded up. */
export function halvesOf(width: number, height: number) {
  const levels = [{ offset: 0, width, height }];
  let last = levels[0];
  while ((last.width > 1 || last.height > 1) && levels.length < MOST_LEVELS) {
    last = {
      offset: last.offset + last.width * last.height,
      width: Math.max(1, Math.ceil(last.width / 2)),
      height: Math.max(1, Math.ceil(last.height / 2)),
    };
    levels.push(last);
  }
  return levels;
}

const CHAIN_WGSL = /* wgsl */ `
struct Halve {
  source: u32,
  source_width: u32,
  source_height: u32,
  to: u32,
  width: u32,
  height: u32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> levels: array<vec4f>;
@group(0) @binding(2) var<uniform> halve: Halve;

// The picture premultiplied, its last row and column held.
fn picture_at(x: u32, y: u32) -> vec4f {
  let c = textureLoad(input, min(vec2u(x, y), textureDimensions(input) - 1u), 0);
  return vec4f(c.rgb * c.a, c.a);
}

// The first half, from the picture.
@compute @workgroup_size(16, 16)
fn first(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= halve.width || id.y >= halve.height) { return; }
  let x = id.x * 2u;
  let y = id.y * 2u;
  let sum = picture_at(x, y) + picture_at(x + 1u, y) + picture_at(x, y + 1u) + picture_at(x + 1u, y + 1u);
  levels[halve.to + id.y * halve.width + id.x] = sum / 4.0;
}

fn from_at(x: u32, y: u32) -> vec4f {
  return levels[halve.source + min(y, halve.source_height - 1u) * halve.source_width + min(x, halve.source_width - 1u)];
}

// Each next half, from the one before.
@compute @workgroup_size(16, 16)
fn next(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= halve.width || id.y >= halve.height) { return; }
  let x = id.x * 2u;
  let y = id.y * 2u;
  let sum = from_at(x, y) + from_at(x + 1u, y) + from_at(x, y + 1u) + from_at(x + 1u, y + 1u);
  levels[halve.to + id.y * halve.width + id.x] = sum / 4.0;
}
`;

const DRAW_WGSL = /* wgsl */ `
struct Values {
  width: f32,
  height: f32,
  cubic: u32,
  top: u32,
  // Each half: where it starts in the halves' buffer, its width and
  // height (the picture itself, level 0, is read from its texture).
  levels: array<vec4u, ${MOST_LEVELS}>,
}
@group(0) @binding(0) var<uniform> values: Values;
@group(0) @binding(1) var<storage, read> levels: array<vec4f>;
@group(0) @binding(2) var picture: texture_2d<f32>;
// One cell's triangles, ${RECORD_FLOATS} floats each (mesh.ts's cellRecords).
@group(0) @binding(3) var<storage, read> cells: array<f32>;

// A corner, and its triangle's own (mesh.ts's meshCorners).
struct Corner {
  @location(0) at: vec3f,
  @location(1) lod_reach: vec2f,
  @location(2) box: vec4f,
  @location(3) origin: vec2f,
  @location(4) du: vec2f,
  @location(5) dv: vec2f,
  @location(6) side_a: vec3f,
  @location(7) side_b: vec3f,
  @location(8) side_c: vec3f,
}
struct Shade {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(flat) lod_reach: vec2f,
  @location(1) @interpolate(flat) box: vec4f,
  @location(2) @interpolate(flat) origin: vec2f,
  @location(3) @interpolate(flat) du: vec2f,
  @location(4) @interpolate(flat) dv: vec2f,
  @location(5) @interpolate(flat) side_a: vec3f,
  @location(6) @interpolate(flat) side_b: vec3f,
  @location(7) @interpolate(flat) side_c: vec3f,
}

fn clip_of(x: f32, y: f32, depth: f32) -> vec4f {
  return vec4f(x / values.width * 2.0 - 1.0, 1.0 - y / values.height * 2.0, depth, 1.0);
}

@vertex
fn corner(c: Corner) -> Shade {
  var out: Shade;
  out.position = clip_of(c.at.x, c.at.y, c.at.z);
  out.lod_reach = c.lod_reach;
  out.box = c.box;
  out.origin = c.origin;
  out.du = c.du;
  out.dv = c.dv;
  out.side_a = c.side_a;
  out.side_b = c.side_b;
  out.side_c = c.side_c;
  return out;
}

fn texel(level: u32, x: i32, y: i32) -> vec4f {
  let info = values.levels[level];
  if (x < 0 || y < 0 || x >= i32(info.y) || y >= i32(info.z)) { return vec4f(0.0); }
  if (level == 0u) {
    let c = textureLoad(picture, vec2i(x, y), 0);
    return vec4f(c.rgb * c.a, c.a);
  }
  return levels[info.x + u32(y) * info.y + u32(x)];
}

fn bilinear(level: u32, uv: vec2f) -> vec4f {
  let info = values.levels[level];
  let p = uv * vec2f(f32(info.y), f32(info.z)) - 0.5;
  let base = floor(p);
  let f = p - base;
  let i = vec2i(base);
  let top = mix(texel(level, i.x, i.y), texel(level, i.x + 1, i.y), f.x);
  let bottom = mix(texel(level, i.x, i.y + 1), texel(level, i.x + 1, i.y + 1), f.x);
  return mix(top, bottom, f.y);
}

fn catmull_rom(t: f32) -> vec4f {
  let t2 = t * t;
  let t3 = t2 * t;
  return vec4f(
    -0.5 * t3 + t2 - 0.5 * t,
    1.5 * t3 - 2.5 * t2 + 1.0,
    -1.5 * t3 + 2.0 * t2 + 0.5 * t,
    0.5 * t3 - 0.5 * t2,
  );
}

fn bicubic(uv: vec2f) -> vec4f {
  let info = values.levels[0];
  let p = uv * vec2f(f32(info.y), f32(info.z)) - 0.5;
  let base = floor(p);
  let wx = catmull_rom(p.x - base.x);
  let wy = catmull_rom(p.y - base.y);
  let i = vec2i(base) - 1;
  var sum = vec4f(0.0);
  for (var row = 0; row < 4; row++) {
    let line =
      texel(0u, i.x, i.y + row) * wx[0] +
      texel(0u, i.x + 1, i.y + row) * wx[1] +
      texel(0u, i.x + 2, i.y + row) * wx[2] +
      texel(0u, i.x + 3, i.y + row) * wx[3];
    sum += line * wy[row];
  }
  return sum;
}

// Whether a triangle draws at a pixel's middle \`p\`: when the pixel is in
// its box and in it, or within its reach past every side.
fn covers(p: vec2f, reach: f32, box: vec4f, side_a: vec3f, side_b: vec3f, side_c: vec3f) -> bool {
  let pixel = floor(p);
  let d = p - box.xy;
  return !(pixel.x < box.x || pixel.y < box.y || pixel.x > box.z || pixel.y > box.w ||
    dot(side_a.xy, d) + side_a.z < -reach ||
    dot(side_b.xy, d) + side_b.z < -reach ||
    dot(side_c.xy, d) + side_c.z < -reach);
}

// What it draws there.
fn read_at(p: vec2f, lod: f32, box: vec4f, origin: vec2f, du: vec2f, dv: vec2f) -> vec4f {
  let d = p - box.xy;
  let uv = origin + vec2f(dot(du, d), dot(dv, d));
  var sum: vec4f;
  if (values.cubic == 1u && lod == 0.0) {
    sum = bicubic(uv);
  } else {
    let l0 = floor(lod);
    let between = lod - l0;
    sum = bilinear(u32(l0), uv) * (1.0 - between);
    if (between > 0.0) {
      sum += bilinear(min(values.top, u32(l0) + 1u), uv) * between;
    }
  }
  if (sum.a <= 0.0) { return vec4f(0.0); }
  // Bicubic reading overshoots a hard edge a little: the alpha is kept to 1.
  return vec4f(sum.rgb / sum.a, min(sum.a, 1.0));
}

@fragment
fn shade(s: Shade) -> @location(0) vec4f {
  let p = s.position.xy;
  if (!covers(p, s.lod_reach.y, s.box, s.side_a, s.side_b, s.side_c)) { discard; }
  return read_at(p, s.lod_reach.x, s.box, s.origin, s.du, s.dv);
}

// One cell over its hull: \`span\` is its first triangle in \`cells\` and
// how many it has.
struct CellCorner {
  @location(0) at: vec3f,
  @location(1) span: vec2u,
}
struct CellShade {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(flat) span: vec2u,
}

@vertex
fn cell_corner(c: CellCorner) -> CellShade {
  var out: CellShade;
  out.position = clip_of(c.at.x, c.at.y, c.at.z);
  out.span = c.span;
  return out;
}

fn vec3_at(at: u32) -> vec3f {
  return vec3f(cells[at], cells[at + 1u], cells[at + 2u]);
}

fn vec4_at(at: u32) -> vec4f {
  return vec4f(cells[at], cells[at + 1u], cells[at + 2u], cells[at + 3u]);
}

// Where the first of the cell's triangles the pixel is in starts in
// \`cells\`, as a depth test keeps the first drawn; NOWHERE in none. The
// picture is read after the search, once, never in the loop: Chromium's
// software adapter (no GPU) takes minutes to compile a loop that reads two
// halves on every turn, and the page hangs till it has.
const NOWHERE = 0xffffffffu;
fn triangle_at(p: vec2f, span: vec2u) -> u32 {
  for (var k = 0u; k < span.y; k++) {
    let at = (span.x + k) * ${RECORD_FLOATS}u;
    if (covers(p, cells[at + 1u], vec4_at(at + 2u), vec3_at(at + 12u), vec3_at(at + 15u), vec3_at(at + 18u))) {
      return at;
    }
  }
  return NOWHERE;
}

fn cell_read(p: vec2f, at: u32) -> vec4f {
  return read_at(
    p,
    cells[at],
    vec4_at(at + 2u),
    vec2f(cells[at + 6u], cells[at + 7u]),
    vec2f(cells[at + 8u], cells[at + 9u]),
    vec2f(cells[at + 10u], cells[at + 11u]),
  );
}

@fragment
fn shade_cell(s: CellShade) -> @location(0) vec4f {
  let at = triangle_at(s.position.xy, s.span);
  if (at == NOWHERE) { discard; }
  return cell_read(s.position.xy, at);
}

// Premultiplied, to lay under the copies drawn before it.
@fragment
fn shade_cell_under(s: CellShade) -> @location(0) vec4f {
  let at = triangle_at(s.position.xy, s.span);
  if (at == NOWHERE) { discard; }
  let c = cell_read(s.position.xy, at);
  return vec4f(c.rgb * c.a, c.a);
}

// Only the depth: where a copy fully shows, the ones under it are hidden.
@fragment
fn cover() -> @location(0) vec4f {
  return vec4f(0.0);
}
`;

type Pipelines = {
  first: GPUComputePipeline;
  next: GPUComputePipeline;
  draw: GPURenderPipeline;
  cell: GPURenderPipeline;
  /** Copies laid under one another, and their covered middles; made when the device can blend floats. */
  under?: GPURenderPipeline;
  cover?: GPURenderPipeline;
};

const pipelines = new WeakMap<GPUDevice, Pipelines>();

const vertexFloat = (offset: number, format: GPUVertexFormat, at: number) => ({
  shaderLocation: at,
  offset: offset * 4,
  format,
});

/** A cell's corner: x, y, depth, then its first triangle and how many. */
const CELL_CORNER_WORDS = 5;

const CELL_CORNER: GPUVertexBufferLayout = {
  arrayStride: CELL_CORNER_WORDS * 4,
  attributes: [vertexFloat(0, 'float32x3', 0), vertexFloat(3, 'uint32x2', 1)],
};

/** Depths of the laid copies: a copy is drawn behind where a later one fully shows. */
const COPY_DEPTH = 0.5;
const COVERED = 0;
const COPY_DEPTH_FORMAT: GPUTextureFormat = 'depth16unorm';

function pipelinesOf(device: GPUDevice): Pipelines {
  let made = pipelines.get(device);
  if (!made) {
    const chain = device.createShaderModule({
      label: 'mip chain',
      code: CHAIN_WGSL,
    });
    const draw = device.createShaderModule({
      label: 'resample',
      code: DRAW_WGSL,
    });
    const target: GPUColorTargetState = { format: 'rgba32float' };
    made = {
      first: device.createComputePipeline({
        label: 'mip chain: first',
        layout: 'auto',
        compute: { module: chain, entryPoint: 'first' },
      }),
      next: device.createComputePipeline({
        label: 'mip chain: next',
        layout: 'auto',
        compute: { module: chain, entryPoint: 'next' },
      }),
      draw: device.createRenderPipeline({
        label: 'resample',
        layout: 'auto',
        vertex: {
          module: draw,
          entryPoint: 'corner',
          buffers: [
            {
              arrayStride: CORNER_FLOATS * 4,
              attributes: [
                vertexFloat(0, 'float32x3', 0),
                vertexFloat(3, 'float32x2', 1),
                vertexFloat(5, 'float32x4', 2),
                vertexFloat(9, 'float32x2', 3),
                vertexFloat(11, 'float32x2', 4),
                vertexFloat(13, 'float32x2', 5),
                vertexFloat(15, 'float32x3', 6),
                vertexFloat(18, 'float32x3', 7),
                vertexFloat(21, 'float32x3', 8),
              ],
            },
          ],
        },
        fragment: { module: draw, entryPoint: 'shade', targets: [target] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: {
          format: 'depth32float',
          depthWriteEnabled: true,
          depthCompare: 'less',
        },
      }),
      cell: device.createRenderPipeline({
        label: 'resample: one cell',
        layout: 'auto',
        vertex: {
          module: draw,
          entryPoint: 'cell_corner',
          buffers: [CELL_CORNER],
        },
        fragment: { module: draw, entryPoint: 'shade_cell', targets: [target] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
      }),
    };
    if (device.features.has('float32-blendable')) {
      // Under what is there: what is there + this × (1 − its alpha).
      const under: GPUBlendComponent = {
        srcFactor: 'one-minus-dst-alpha',
        dstFactor: 'one',
        operation: 'add',
      };
      made.under = device.createRenderPipeline({
        label: 'resample: copies laid under',
        layout: 'auto',
        vertex: {
          module: draw,
          entryPoint: 'cell_corner',
          buffers: [CELL_CORNER],
        },
        fragment: {
          module: draw,
          entryPoint: 'shade_cell_under',
          targets: [
            { format: 'rgba32float', blend: { color: under, alpha: under } },
          ],
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: {
          format: COPY_DEPTH_FORMAT,
          depthWriteEnabled: false,
          depthCompare: 'less',
        },
      });
      made.cover = device.createRenderPipeline({
        label: 'resample: covered by a copy',
        layout: 'auto',
        vertex: {
          module: draw,
          entryPoint: 'cell_corner',
          buffers: [CELL_CORNER],
        },
        fragment: {
          module: draw,
          entryPoint: 'cover',
          targets: [{ format: 'rgba32float', writeMask: 0 }],
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: {
          format: COPY_DEPTH_FORMAT,
          depthWriteEnabled: true,
          depthCompare: 'always',
        },
      });
    }
    pipelines.set(device, made);
  }
  return made;
}

/**
 * The picture's halves, in one buffer: the first `deepest` of them past
 * the picture itself (which is read from its texture), each made from the
 * one before as `halvesOf` lays them; a stand-in when none are needed.
 */
type Chain = {
  buffer: GPUBuffer;
  halves: ReturnType<typeof halvesOf>;
  /** Where the first half starts in `halvesOf`'s places: the buffer begins there. */
  start: number;
};

function chainOf(device: GPUDevice, picture: Picture, deepest: number): Chain {
  const halves = halvesOf(picture.width, picture.height);
  const built = Math.min(deepest, halves.length - 1);
  const start = halves[1]?.offset ?? 0;
  const last = halves[built];
  const end = built ? last.offset + last.width * last.height : start;
  const buffer = device.createBuffer({
    size: Math.max(16, (end - start) * 16),
    usage: BUFFER.STORAGE,
  });
  if (!built) return { buffer, halves, start };
  const { first, next } = pipelinesOf(device);
  const uniforms: GPUBuffer[] = [];
  const encoder = device.createCommandEncoder({ label: 'mip chain' });
  const pass = encoder.beginComputePass();
  for (let i = 1; i <= built; i++) {
    const from = halves[i - 1];
    const to = halves[i];
    const uniform = device.createBuffer({
      size: 32,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(
      uniform,
      0,
      new Uint32Array([
        i > 1 ? from.offset - start : 0,
        from.width,
        from.height,
        to.offset - start,
        to.width,
        to.height,
        0,
        0,
      ]),
    );
    uniforms.push(uniform);
    // A layout made from a shader leaves out what it never reads: the
    // first half reads the picture, the others the half before.
    const pipeline = i === 1 ? first : next;
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          ...(i === 1
            ? [{ binding: 0, resource: picture.texture.createView() }]
            : []),
          { binding: 1, resource: { buffer } },
          { binding: 2, resource: { buffer: uniform } },
        ],
      }),
    );
    pass.dispatchWorkgroups(
      Math.ceil(to.width / 16),
      Math.ceil(to.height / 16),
    );
  }
  pass.end();
  device.queue.submit([encoder.finish()]);
  for (const uniform of uniforms) uniform.destroy();
  return { buffer, halves, start };
}

/** The draw's numbers (`Values`): the output's size, how the picture is read, its halves. */
function valuesOf(
  device: GPUDevice,
  chain: Chain,
  size: Size,
  resampling: Resampling,
): GPUBuffer {
  const numbers = new ArrayBuffer(16 + 16 * MOST_LEVELS);
  new Float32Array(numbers, 0, 2).set([size.width, size.height]);
  new Uint32Array(numbers, 8, 2).set([
    resampling === 'bicubic' ? 1 : 0,
    chain.halves.length - 1,
  ]);
  const levels = new Uint32Array(numbers, 16, 4 * MOST_LEVELS);
  chain.halves.forEach((half, i) => {
    levels.set(
      [i ? half.offset - chain.start : 0, half.width, half.height, 0],
      i * 4,
    );
  });
  const uniform = device.createBuffer({
    size: numbers.byteLength,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(uniform, 0, numbers);
  return uniform;
}

/**
 * Where the picture's grid lands in a `size` picture through `map` (0–1
 * of the picture to pixels): one cell when the map is affine (`least`
 * null), else `render/distort.ts`'s mesh of at least `least` cells a
 * side, finer as it lands larger. Null when it lands off the picture.
 */
export function meshOf(
  map: (s: number, t: number) => [number, number],
  size: Size,
  least: number | null,
): { points: Float64Array; cells: number } | null {
  if (least === null) {
    return {
      points: Float64Array.from([
        ...map(0, 0),
        ...map(1, 0),
        ...map(0, 1),
        ...map(1, 1),
      ]),
      cells: 1,
    };
  }
  const grid = meshGrid(map, size, least);
  if (!grid) return null;
  const points = Float64Array.from(grid.points);
  for (let k = 0; k < points.length; k += 2) {
    points[k] += grid.x0;
    points[k + 1] += grid.y0;
  }
  return { points, cells: grid.cells };
}

/** The triangles of the picture's one cell through `map` in a `size` picture (`meshCorners`). */
function cellCorners(
  picture: Picture,
  map: (s: number, t: number) => [number, number],
  size: Size,
): Float32Array {
  const mesh = meshOf(map, size, null) as { points: Float64Array };
  const top = halvesOf(picture.width, picture.height).length - 1;
  return meshCorners(mesh.points, 1, 1, picture, size, top);
}

/** A cell to draw: its triangles (`meshCorners`), at `first` on in the records. */
type Cell = { corners: Float32Array; first: number; count: number };

/**
 * The corners (`CELL_CORNER`) of each cell's hull at `depth`, in the
 * order given, and how many each has.
 */
function hullCorners(cells: Cell[], depth: number) {
  const fans = cells.map(({ corners }) => hullTriangles(corners));
  const counts = fans.map((fan) => fan.length / 2);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const data = new ArrayBuffer(Math.max(1, total) * CELL_CORNER_WORDS * 4);
  const floats = new Float32Array(data);
  const words = new Uint32Array(data);
  let at = 0;
  cells.forEach(({ first, count }, i) => {
    const fan = fans[i];
    for (let k = 0; k < fan.length; k += 2) {
      floats.set([fan[k], fan[k + 1], depth], at);
      words.set([first, count], at + 3);
      at += CELL_CORNER_WORDS;
    }
  });
  return { data, counts };
}

/** A buffer holding `data`. */
function bufferOf(
  device: GPUDevice,
  data: ArrayBuffer | Float32Array,
  usage: number,
): GPUBuffer {
  const buffer = device.createBuffer({
    size: Math.max(16, Math.ceil(data.byteLength / 4) * 4),
    usage: usage | BUFFER.COPY_DST,
  });
  if (data.byteLength) device.queue.writeBuffer(buffer, 0, data);
  return buffer;
}

/**
 * `picture` drawn through `map` (a point of it, 0–1 across and down, to
 * pixels of a `size` picture) on a clear picture of that size, in a mesh
 * as `meshOf` lays it, read as `resampling` says where it is not shrunk.
 * A new picture; `picture` is left to the caller.
 */
export function mappedPicture(
  device: GPUDevice,
  picture: Picture,
  map: (s: number, t: number) => [number, number],
  size: Size,
  least: number | null,
  resampling: Resampling = 'bilinear',
): Picture {
  const output = newPicture(device, size.width, size.height);
  const mesh = meshOf(map, size, least);
  const top = halvesOf(picture.width, picture.height).length - 1;
  const corners = mesh
    ? meshCorners(mesh.points, mesh.cells, mesh.cells, picture, size, top)
    : new Float32Array(0);
  const pipes = pipelinesOf(device);
  const buffers: GPUBuffer[] = [];
  const textures: GPUTexture[] = [];
  const encoder = device.createCommandEncoder({ label: 'resample' });
  const color: GPURenderPassColorAttachment = {
    view: output.texture.createView(),
    clearValue: { r: 0, g: 0, b: 0, a: 0 },
    loadOp: 'clear',
    storeOp: 'store',
  };
  if (!corners.length) {
    encoder.beginRenderPass({ colorAttachments: [color] }).end();
  } else {
    const chain = chainOf(device, picture, deepestLevel(corners));
    const uniform = valuesOf(device, chain, size, resampling);
    buffers.push(chain.buffer, uniform);
    const view = picture.texture.createView();
    if (least === null) {
      // One cell: over its hull, without a depth test.
      const records = bufferOf(device, cellRecords(corners), BUFFER.STORAGE);
      const count = corners.length / (3 * CORNER_FLOATS);
      const hull = hullCorners([{ corners, first: 0, count }], 0);
      const vertices = bufferOf(device, hull.data, BUFFER.VERTEX);
      buffers.push(records, vertices);
      const pass = encoder.beginRenderPass({ colorAttachments: [color] });
      pass.setPipeline(pipes.cell);
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: pipes.cell.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: uniform } },
            { binding: 1, resource: { buffer: chain.buffer } },
            { binding: 2, resource: view },
            { binding: 3, resource: { buffer: records } },
          ],
        }),
      );
      pass.setVertexBuffer(0, vertices);
      pass.draw(hull.counts[0]);
      pass.end();
    } else {
      const depth = device.createTexture({
        size: [size.width, size.height],
        format: 'depth32float',
        usage: TEXTURE.RENDER_ATTACHMENT,
      });
      textures.push(depth);
      const vertices = bufferOf(device, corners, BUFFER.VERTEX);
      buffers.push(vertices);
      const pass = encoder.beginRenderPass({
        colorAttachments: [color],
        depthStencilAttachment: {
          view: depth.createView(),
          depthClearValue: 1,
          depthLoadOp: 'clear',
          depthStoreOp: 'discard',
        },
      });
      pass.setPipeline(pipes.draw);
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: pipes.draw.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: uniform } },
            { binding: 1, resource: { buffer: chain.buffer } },
            { binding: 2, resource: view },
          ],
        }),
      );
      pass.setVertexBuffer(0, vertices);
      pass.draw(corners.length / CORNER_FLOATS);
      pass.end();
    }
  }
  device.queue.submit([encoder.finish()]);
  for (const buffer of buffers) buffer.destroy();
  for (const texture of textures) texture.destroy();
  return output;
}

/** Straight color again from premultiplied (what copies laid under one another add up to). */
const STRAIGHT: PixelPass = {
  name: 'resample: straight',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (color.a <= 0.0) { return vec4f(0.0); }
  return vec4f(color.rgb / color.a, color.a);
}
`,
};

/** How far in from its edges a copy read at the picture itself fully shows, in its pixels: past bicubic's reach. */
const SHOWN_IN = 3;

/**
 * `picture` drawn through each of `maps` as `mappedPicture` draws one
 * cell (`resampling` where it is not shrunk), each laid over the ones
 * before it in floats (the first over clear), as a new `size` picture;
 * `picture` is left to the caller. All in one pass, the last first, each
 * laid under what is there: the same sum as each laid over the ones
 * before. An `opaque` picture's copy hides what is under it where it
 * fully shows (read at the picture itself, every pixel it reads in it),
 * and those pixels of the copies under it are not drawn. Null when the
 * device cannot blend floats (`float32-blendable`): the caller lays each.
 */
export function laidCopies(
  device: GPUDevice,
  picture: Picture,
  maps: ((s: number, t: number) => [number, number])[],
  size: Size,
  resampling: Resampling,
  opaque: boolean,
): Picture | null {
  const pipes = pipelinesOf(device);
  const { under, cover } = pipes;
  if (!under || !cover) return null;
  const accumulated = newPicture(device, size.width, size.height);
  const depth = device.createTexture({
    size: [size.width, size.height],
    format: COPY_DEPTH_FORMAT,
    usage: TEXTURE.RENDER_ATTACHMENT,
  });
  const cells: Cell[] = [];
  let first = 0;
  let deepest = 0;
  for (const map of maps) {
    const corners = cellCorners(picture, map, size);
    const count = corners.length / (3 * CORNER_FLOATS);
    cells.push({ corners, first, count });
    first += count;
    deepest = Math.max(deepest, deepestLevel(corners));
  }
  const records = new Float32Array(first * RECORD_FLOATS);
  for (const cell of cells) {
    records.set(cellRecords(cell.corners), cell.first * RECORD_FLOATS);
  }
  // Each copy's covered middle: the picture short of its edges by more
  // than a reading reaches, where a copy read at the picture itself is
  // whole (only when nothing shrinks, so every copy reads the picture).
  const covers =
    opaque &&
    deepest === 0 &&
    picture.width > 2 * SHOWN_IN &&
    picture.height > 2 * SHOWN_IN;
  // Two triangles a copy, the last copy's first, as the copies are drawn.
  const order = [...cells].reverse();
  const coverVertices = new Float32Array(
    Math.max(1, covers ? maps.length * 6 : 0) * CELL_CORNER_WORDS,
  );
  if (covers) {
    const s0 = SHOWN_IN / picture.width;
    const t0 = SHOWN_IN / picture.height;
    [...maps].reverse().forEach((map, k) => {
      const a = map(s0, t0);
      const b = map(1 - s0, t0);
      const c = map(s0, 1 - t0);
      const d = map(1 - s0, 1 - t0);
      [a, b, d, a, d, c].forEach(([x, y], j) => {
        coverVertices.set([x, y, COVERED], (k * 6 + j) * CELL_CORNER_WORDS);
      });
    });
  }
  const chain = chainOf(device, picture, deepest);
  const uniform = valuesOf(device, chain, size, resampling);
  const hulls = hullCorners(order, COPY_DEPTH);
  const buffers = [
    chain.buffer,
    uniform,
    bufferOf(device, records, BUFFER.STORAGE),
    bufferOf(device, hulls.data, BUFFER.VERTEX),
    bufferOf(device, coverVertices, BUFFER.VERTEX),
  ];
  const [, , recordBuffer, hullBuffer, coverBuffer] = buffers;
  const encoder = device.createCommandEncoder({ label: 'laid copies' });
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: accumulated.texture.createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: 'clear',
        storeOp: 'store',
      },
    ],
    depthStencilAttachment: {
      view: depth.createView(),
      depthClearValue: 1,
      depthLoadOp: 'clear',
      depthStoreOp: 'discard',
    },
  });
  const drawing = device.createBindGroup({
    layout: under.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 1, resource: { buffer: chain.buffer } },
      { binding: 2, resource: picture.texture.createView() },
      { binding: 3, resource: { buffer: recordBuffer } },
    ],
  });
  const covering = device.createBindGroup({
    layout: cover.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: uniform } }],
  });
  let hullAt = 0;
  hulls.counts.forEach((corners, k) => {
    if (corners) {
      pass.setPipeline(under);
      pass.setBindGroup(0, drawing);
      pass.setVertexBuffer(0, hullBuffer);
      pass.draw(corners, 1, hullAt);
      hullAt += corners;
    }
    if (covers) {
      pass.setPipeline(cover);
      pass.setBindGroup(0, covering);
      pass.setVertexBuffer(0, coverBuffer);
      pass.draw(6, 1, k * 6);
    }
  });
  pass.end();
  device.queue.submit([encoder.finish()]);
  for (const buffer of buffers) buffer.destroy();
  depth.destroy();
  const out = runPixelPass(device, STRAIGHT, accumulated, {});
  closePicture(device, accumulated);
  return out;
}

/**
 * A picture drawn into a box of the image (`render/placed.ts`'s
 * `drawPlaced`): moved, scaled, turned, slanted or flipped, read
 * bicubically where it is enlarged; bent by its corners or warp as
 * `drawDistorted` bends it, in its mesh. A new picture `image` big.
 */
export function placedPicture(
  device: GPUDevice,
  picture: Picture,
  placement: Placement,
  image: Size,
): Picture {
  const map = pictureMap(placement, image);
  if (!isDistorted(placement)) {
    return mappedPicture(device, picture, map, image, null, 'bicubic');
  }
  return mappedPicture(
    device,
    picture,
    map,
    image,
    placement.warp ? warpCells(placement.warp) : 4,
  );
}

/**
 * The part of `picture` in `area` (0–1 of it, reaching past it where it
 * likes: that part is clear), at the picture's own pixels
 * (`render/placed.ts`'s `partOf`). A new picture.
 */
export function partOfPicture(
  device: GPUDevice,
  picture: Picture,
  area: Rect,
): Picture {
  const size = {
    width: Math.max(1, Math.round(area.width * picture.width)),
    height: Math.max(1, Math.round(area.height * picture.height)),
  };
  const dx = -area.x * picture.width;
  const dy = -area.y * picture.height;
  return mappedPicture(
    device,
    picture,
    (s, t) => [s * picture.width + dx, t * picture.height + dy],
    size,
    null,
  );
}

/** `picture` stretched to `size` (a mask or an asset drawn to fit). A new picture. */
export function stretchedPicture(
  device: GPUDevice,
  picture: Picture,
  size: Size,
): Picture {
  return mappedPicture(
    device,
    picture,
    (s, t) => [s * size.width, t * size.height],
    size,
    null,
  );
}

/*
 * Worker only. A picture made smaller on the GPU by area: each new pixel
 * the mean of the old pixels its square covers (parts of pixels counted
 * by how much of them it covers), on premultiplied color so see-through
 * pixels count for what shows of them. Across, then down; a part of the
 * picture (`box`, its edges anywhere) the same, from where it starts:
 * across only the rows it touches, down from its top within them. What
 * a mosaic's cells or a halftone's dots stand for, and a copy drawn
 * smaller (`copies.ts`); a canvas scaling down samples a few pixels
 * instead.
 */

const ACROSS: PixelPass = {
  name: 'shrink across',
  values: ['span', 'left', 'row'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let start = values.left + f32(here.x) * values.span;
  let end = start + values.span;
  let last = i32(textureDimensions(input).x) - 1;
  let y = here.y + u32(values.row);
  var sum = vec4f(0.0);
  for (var i = i32(floor(start)); f32(i) < end; i++) {
    let cover = min(end, f32(i + 1)) - max(start, f32(i));
    let c = textureLoad(input, vec2u(u32(clamp(i, 0, last)), y), 0);
    sum += vec4f(c.rgb * c.a, c.a) * cover;
  }
  return sum / values.span;
}
`,
};

const DOWN: PixelPass = {
  name: 'shrink down',
  values: ['span', 'top'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let start = values.top + f32(here.y) * values.span;
  let end = start + values.span;
  let last = i32(textureDimensions(input).y) - 1;
  var sum = vec4f(0.0);
  for (var i = i32(floor(start)); f32(i) < end; i++) {
    let cover = min(end, f32(i + 1)) - max(start, f32(i));
    sum += textureLoad(input, vec2u(here.x, u32(clamp(i, 0, last))), 0) * cover;
  }
  let mean = sum / values.span;
  if (mean.a <= 0.0) { return vec4f(0.0); }
  return vec4f(mean.rgb / mean.a, mean.a);
}
`,
};

/**
 * `box` of `picture` (pixels, all of it by default; its edges need not
 * be whole pixels, it stays inside the picture) at `width` × `height` (no
 * larger than the box), each pixel the mean of what it covers. A new
 * picture; `picture` is left to the caller.
 */
export function shrinkPicture(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
  box: Rect = { x: 0, y: 0, width: picture.width, height: picture.height },
): Picture {
  // The rows the box touches, from the first.
  const row = Math.max(0, Math.floor(box.y));
  const rows = Math.max(
    1,
    Math.min(picture.height, Math.ceil(box.y + box.height)) - row,
  );
  const across = runPixelPass(
    device,
    ACROSS,
    picture,
    { span: box.width / width, left: box.x, row },
    { width, height: rows },
  );
  const out = runPixelPass(
    device,
    DOWN,
    across,
    { span: box.height / height, top: box.y - row },
    { width, height },
  );
  closePicture(device, across);
  return out;
}
