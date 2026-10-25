import { isDistorted, pictureMap, warpCells } from '../../core/placement';
import type { Placement, Rect, Size } from '../../core/types';
import { meshGrid } from '../distort';
import { BUFFER, TEXTURE } from './flags';
import { CORNER_FLOATS, meshCorners } from './mesh';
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

@compute @workgroup_size(16, 16)
fn first(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(input);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let c = textureLoad(input, id.xy, 0);
  levels[id.y * size.x + id.x] = vec4f(c.rgb * c.a, c.a);
}

fn from_at(x: u32, y: u32) -> vec4f {
  return levels[halve.source + min(y, halve.source_height - 1u) * halve.source_width + min(x, halve.source_width - 1u)];
}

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
  // Each half: where it starts, its width and height.
  levels: array<vec4u, ${MOST_LEVELS}>,
}
@group(0) @binding(0) var<uniform> values: Values;
@group(0) @binding(1) var<storage, read> levels: array<vec4f>;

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

@vertex
fn corner(c: Corner) -> Shade {
  var out: Shade;
  out.position = vec4f(
    c.at.x / values.width * 2.0 - 1.0,
    1.0 - c.at.y / values.height * 2.0,
    c.at.z,
    1.0,
  );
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

@fragment
fn shade(s: Shade) -> @location(0) vec4f {
  let p = s.position.xy;
  let pixel = floor(p);
  if (pixel.x < s.box.x || pixel.y < s.box.y || pixel.x > s.box.z || pixel.y > s.box.w) {
    discard;
  }
  let d = p - s.box.xy;
  // In the triangle, or within its reach past every side.
  let reach = -s.lod_reach.y;
  if (dot(s.side_a.xy, d) + s.side_a.z < reach ||
      dot(s.side_b.xy, d) + s.side_b.z < reach ||
      dot(s.side_c.xy, d) + s.side_c.z < reach) {
    discard;
  }
  let lod = s.lod_reach.x;
  let uv = s.origin + vec2f(dot(s.du, d), dot(s.dv, d));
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
`;

type Pipelines = {
  first: GPUComputePipeline;
  next: GPUComputePipeline;
  draw: GPURenderPipeline;
};

const pipelines = new WeakMap<GPUDevice, Pipelines>();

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
    const float = (offset: number, format: GPUVertexFormat, at: number) => ({
      shaderLocation: at,
      offset: offset * 4,
      format,
    });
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
                float(0, 'float32x3', 0),
                float(3, 'float32x2', 1),
                float(5, 'float32x4', 2),
                float(9, 'float32x2', 3),
                float(11, 'float32x2', 4),
                float(13, 'float32x2', 5),
                float(15, 'float32x3', 6),
                float(18, 'float32x3', 7),
                float(21, 'float32x3', 8),
              ],
            },
          ],
        },
        fragment: {
          module: draw,
          entryPoint: 'shade',
          targets: [{ format: 'rgba32float' }],
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: {
          format: 'depth32float',
          depthWriteEnabled: true,
          depthCompare: 'less',
        },
      }),
    };
    pipelines.set(device, made);
  }
  return made;
}

/** The picture premultiplied with its halves, in one buffer (`halvesOf`). */
function chainOf(device: GPUDevice, picture: Picture) {
  const halves = halvesOf(picture.width, picture.height);
  const last = halves[halves.length - 1];
  const buffer = device.createBuffer({
    size: (last.offset + last.width * last.height) * 16,
    usage: BUFFER.STORAGE,
  });
  const { first, next } = pipelinesOf(device);
  const uniforms: GPUBuffer[] = [];
  const encoder = device.createCommandEncoder({ label: 'mip chain' });
  const pass = encoder.beginComputePass();
  // A layout made from a shader leaves out what it never reads: the first
  // half reads the picture, the others the half before.
  pass.setPipeline(first);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: first.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: { buffer } },
      ],
    }),
  );
  pass.dispatchWorkgroups(
    Math.ceil(picture.width / 16),
    Math.ceil(picture.height / 16),
  );
  pass.setPipeline(next);
  for (let i = 1; i < halves.length; i++) {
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
        from.offset,
        from.width,
        from.height,
        to.offset,
        to.width,
        to.height,
        0,
        0,
      ]),
    );
    uniforms.push(uniform);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: next.getBindGroupLayout(0),
        entries: [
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
  return { buffer, halves };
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
  const chain = mesh ? chainOf(device, picture) : null;
  const corners =
    mesh && chain
      ? meshCorners(
          mesh.points,
          mesh.cells,
          mesh.cells,
          picture,
          size,
          chain.halves.length - 1,
        )
      : new Float32Array(0);
  const { draw } = pipelinesOf(device);
  const depth = device.createTexture({
    size: [size.width, size.height],
    format: 'depth32float',
    usage: TEXTURE.RENDER_ATTACHMENT,
  });
  const encoder = device.createCommandEncoder({ label: 'resample' });
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: output.texture.createView(),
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
  const buffers: GPUBuffer[] = [];
  if (chain && corners.length) {
    const numbers = new ArrayBuffer(16 + 16 * MOST_LEVELS);
    new Float32Array(numbers, 0, 2).set([size.width, size.height]);
    new Uint32Array(numbers, 8, 2).set([
      resampling === 'bicubic' ? 1 : 0,
      chain.halves.length - 1,
    ]);
    const levels = new Uint32Array(numbers, 16, 4 * MOST_LEVELS);
    chain.halves.forEach((half, i) => {
      levels.set([half.offset, half.width, half.height, 0], i * 4);
    });
    const uniform = device.createBuffer({
      size: numbers.byteLength,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(uniform, 0, numbers);
    const vertices = device.createBuffer({
      size: corners.byteLength,
      usage: BUFFER.VERTEX | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(vertices, 0, corners);
    buffers.push(uniform, vertices, chain.buffer);
    pass.setPipeline(draw);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: draw.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uniform } },
          { binding: 1, resource: { buffer: chain.buffer } },
        ],
      }),
    );
    pass.setVertexBuffer(0, vertices);
    pass.draw(corners.length / CORNER_FLOATS);
  }
  pass.end();
  device.queue.submit([encoder.finish()]);
  for (const buffer of buffers) buffer.destroy();
  depth.destroy();
  return output;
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
