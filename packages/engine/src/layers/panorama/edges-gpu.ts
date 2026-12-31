import type { TileBox } from '../../core/pixels/picture-tiles';
import type { Plane, SpillPool } from '../../core/pixels/spill-plane';
import {
  type BandKernel,
  type Grid,
  gridOfPicture,
  gridOfPlane,
  type Rows,
  rowsInMemory,
  rowsSpilled,
} from '../../render/gpu/bands';
import { type PixelTest, testedBoxesOf } from '../../render/gpu/bounds';
import { BUFFER, MAP_READ, TEXTURE } from '../../render/gpu/flags';
import { type CountPass, runCountPass } from '../../render/gpu/math/count';
import { computePipeline } from '../../render/gpu/pass';
import { gpuFill, holeOnGpu, matchOnGpu } from '../../render/gpu/patch-match';
import {
  boxOfPicture,
  closePicture,
  floatsOf,
  PICTURE_FORMAT,
  type Picture,
} from '../../render/gpu/picture';
import { pictureOfBox } from '../../render/gpu/tiles';
import { cellsOf, markedIn, matchBytes } from '../../retouch/fill-match';
import {
  CELL,
  type Edges,
  edgesOf,
  FINE,
  filledBox,
  filledGrid,
  stretchedFrom,
  stretchTable,
} from '../../stack/boundary-warp';
import {
  CLEAR_ALPHA,
  FILL_BYTES_A_PIXEL,
  FILL_CUT,
  type FillCut,
  type FillPiece,
  fillCores,
  fillPieces,
  leavesRim,
} from '../../stack/fill-edges';
import { clearOf, coverageOf } from '../../stack/spilled';

/*
 * Worker only. A stitched panorama's edge on the GPU: warped out to its
 * rectangle (`stack/boundary-warp.ts`'s `boundaryWarp` and `cropToFilled`
 * are its reference) or filled from the picture
 * (`stack/fill-edges.ts`'s `filledParallel`). The
 * panorama is never read off the GPU: only where each line of it starts
 * and ends is, and which cells of a small grid have clear in them; the CPU
 * says from those how each line stretches and what box is kept, and the
 * GPU moves the pixels. Past the memory budget the same passes run a band
 * of rows at a time over the panorama's plane in a spill pool
 * (`render/gpu/bands.ts`), and the same pieces are filled in the same
 * order: the same floats, bit for bit.
 */

/** Whether a pixel is clear: what Fill Edges fills, and a warp takes for outside the picture. */
const WGSL_CLEAR = `fn is_clear(a: f32) -> bool { return a < ${CLEAR_ALPHA}; }`;

/** One compute pass, its resources bound in order; `found` (a storage buffer it writes) read back. */
async function foundBy(
  device: GPUDevice,
  label: string,
  code: string,
  resources: (found: GPUBuffer) => GPUBindingResource[],
  bytes: number,
  groups: [number, number],
): Promise<ArrayBuffer> {
  const pipeline = computePipeline(device, label, code);
  const found = device.createBuffer({
    size: bytes,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
  });
  const read = device.createBuffer({
    size: bytes,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  try {
    const encoder = device.createCommandEncoder({ label });
    const pass = encoder.beginComputePass({ label });
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: resources(found).map((resource, binding) => ({
          binding,
          resource,
        })),
      }),
    );
    pass.dispatchWorkgroups(...groups);
    pass.end();
    encoder.copyBufferToBuffer(found, 0, read, 0, bytes);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(MAP_READ);
    return read.getMappedRange().slice(0);
  } finally {
    found.destroy();
    read.destroy();
  }
}

/* ---------- warped ---------- */

/** Threads a workgroup, one a line. */
const LINES = 64;

/**
 * Where the picture starts and ends along each column (or row), -1 where
 * all of it is clear: a thread a line, walked in from both ends until it
 * meets the picture, so little more than the clear is read.
 */
const coverageCode = (across: boolean) => /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> found: array<vec2i>;
${WGSL_CLEAR}
fn clear_at(line: i32, k: i32) -> bool {
  return is_clear(textureLoad(input, ${across ? 'vec2i(k, line)' : 'vec2i(line, k)'}, 0).a);
}
@compute @workgroup_size(${LINES})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(input));
  let line = i32(id.x);
  let count = ${across ? 'size.y' : 'size.x'};
  let end = ${across ? 'size.x' : 'size.y'};
  if (line >= count) { return; }
  var first = 0;
  while (first < end && clear_at(line, first)) { first++; }
  if (first == end) {
    found[line] = vec2i(-1);
    return;
  }
  var last = end - 1;
  while (clear_at(line, last)) { last--; }
  found[line] = vec2i(first, last);
}
`;

/** `coverageOf` for a grid on the GPU. */
async function coverageOn(
  device: GPUDevice,
  { width, height }: Grid,
  texture: GPUTexture,
  across: boolean,
) {
  const count = across ? height : width;
  const found = new Int32Array(
    await foundBy(
      device,
      `panorama edge ${across ? 'across' : 'down'}`,
      coverageCode(across),
      (buffer) => [texture.createView(), { buffer }],
      count * 8,
      [Math.ceil(count / LINES), 1],
    ),
  );
  const first = new Int32Array(count);
  const last = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    first[i] = found[i * 2];
    last[i] = found[i * 2 + 1];
  }
  return { first, last };
}

/**
 * Each column (or row) stretched as `stretchLines` does: where a pixel
 * reads from added up in whole numbers from the table (`stretchTable`),
 * the two pixels there weighted by alpha, so the clear brings no black in.
 */
const stretchKernel = (across: boolean): BandKernel => ({
  name: `boundary warp ${across ? 'across' : 'down'}`,
  inputs: 1,
  output: 4,
  table: true,
  code: /* wgsl */ `
fn pixel(x: i32, y: i32) -> vec4f {
  let line = ${across ? 'y' : 'x'};
  let k = ${across ? 'x' : 'y'};
  let last = band.inputs[0].${across ? 'x' : 'y'} - 1;
  let at = line * (last / ${CELL} * 2 + 3);
  let cell = k / ${CELL};
  let place = i32(table[at + 2 + cell * 2]) + i32(table[at]) * (k - cell * ${CELL});
  let low = clamp(i32(table[at + 1 + cell * 2]) + (place >> 24u), 0, last);
  let high = min(last, low + 1);
  let t = f32(place & 0xffffff) / ${FINE}.0;
  let a = load(in0, band.inputs[0], ${across ? 'low, y' : 'x, low'});
  let b = load(in0, band.inputs[0], ${across ? 'high, y' : 'x, high'});
  let wa = a.a * (1.0 - t);
  let wb = b.a * t;
  let alpha = wa + wb;
  if (alpha <= 0.0) { return vec4f(0.0); }
  return vec4f((a.rgb * wa + b.rgb * wb) / alpha, alpha);
}
`,
});
const DOWN = stretchKernel(false);
const ACROSS = stretchKernel(true);

/** The rows that rows `from`–`to` of columns stretched between `found` read, one more each way than the doubles say. */
function rowsRead(
  { start, end }: Edges,
  last: number,
  amount: number,
  from: number,
  to: number,
): [number, number] {
  let least = Number.POSITIVE_INFINITY;
  let most = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < start.length; i++) {
    for (const k of [from, to - 1]) {
      const place = stretchedFrom(start[i], end[i], last, k, amount);
      least = Math.min(least, place);
      most = Math.max(most, place);
    }
  }
  return [
    Math.max(0, Math.floor(least) - 1),
    Math.min(last, Math.floor(most) + 2),
  ];
}

/** Where a panorama is: a picture on the GPU, or a plane of a pool's. */
type Where = { rows: Rows; pool: SpillPool | null };

/** `grid` with each column (or row) stretched `amount`; it is let go, unless nothing is stretched. */
async function stretched(
  { rows, pool }: Where,
  grid: Grid,
  across: boolean,
  amount: number,
): Promise<Grid> {
  const { device } = rows;
  const { width, height } = grid;
  let out: Grid | null = null;
  let table: GPUBuffer | null = null;
  let bytes = 0;
  let kept = false;
  try {
    const { first, last } = grid.texture
      ? await coverageOn(device, grid, grid.texture, across)
      : await coverageOf(
          grid.plane as Plane,
          across,
          pool as SpillPool,
          CLEAR_ALPHA,
        );
    const end = (across ? width : height) - 1;
    const found = edgesOf(first, last, end + 1);
    if (!found) {
      kept = true;
      return grid;
    }
    const places = stretchTable(found, end, amount);
    bytes = places.byteLength;
    await pool?.take(bytes);
    table = device.createBuffer({
      size: bytes,
      usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(table, 0, places);
    out = rows.grid(width, height, 4);
    await rows.run(
      across ? ACROSS : DOWN,
      [
        {
          grid,
          reads: across
            ? (from, to) => [from, to - 1]
            : (from, to) => rowsRead(found, end, amount, from, to),
        },
      ],
      out,
      [],
      table,
    );
    await rows.validated();
    return out;
  } catch (error) {
    if (out) rows.close(out);
    throw error;
  } finally {
    table?.destroy();
    pool?.done(bytes);
    if (!kept) rows.close(grid);
  }
}

/** The edge warped `amount` (0–1) of the way out to the rectangle: columns, then rows. */
const warped = async (where: Where, grid: Grid, amount: number) =>
  stretched(where, await stretched(where, grid, false, amount), true, amount);

/** The panorama `picture`, let go, with its edge warped `amount` (0–1) of the way out to its rectangle. */
export async function warpedEdges(
  device: GPUDevice,
  picture: Picture,
  amount: number,
): Promise<Picture> {
  const { texture, width, height } = await warped(
    { rows: rowsInMemory(device), pool: null },
    { ...gridOfPicture(picture), owned: true },
    amount,
  );
  return { texture: texture as GPUTexture, width, height };
}

/** `warpedEdges` past memory: the panorama in a plane of `pool`'s, let go for the one warped. */
export async function warpedPlane(
  device: GPUDevice,
  plane: Plane,
  amount: number,
  pool: SpillPool,
): Promise<Plane> {
  const grid = await warped(
    { rows: rowsSpilled(device, pool), pool },
    { ...gridOfPlane(plane), owned: true },
    amount,
  );
  return grid.plane as Plane;
}

/* ---------- cropped ---------- */

/** Which cells of the filled box's grid (`filledGrid`) have a clear pixel, a bit each: the cell a column and a row are in is the CPU's. */
const CELLS = /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> found: array<atomic<u32>>;
@group(0) @binding(2) var<storage, read> places: array<u32>;
${WGSL_CLEAR}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(input);
  if (any(id.xy >= size) || !is_clear(textureLoad(input, id.xy, 0).a)) { return; }
  let cell = places[id.x] + places[size.x + id.y];
  atomicOr(&found[cell / 32u], 1u << (cell % 32u));
}
`;

/** The panorama `picture`, let go, cropped to the largest box its picture fills: none of the clear left. */
export async function croppedEdges(
  device: GPUDevice,
  picture: Picture,
): Promise<Picture> {
  const { width, height } = picture;
  const grid = filledGrid(width, height);
  const { g, gw, gh } = grid;
  const cellOf = (at: number, most: number) =>
    Math.min(most - 1, Math.floor(at * g));
  const places = new Uint32Array(width + height);
  for (let x = 0; x < width; x++) places[x] = cellOf(x, gw);
  for (let y = 0; y < height; y++) places[width + y] = cellOf(y, gh) * gw;
  const cells = device.createBuffer({
    size: places.byteLength,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  let clear: Uint32Array;
  try {
    device.queue.writeBuffer(cells, 0, places);
    clear = new Uint32Array(
      await foundBy(
        device,
        'panorama clear cells',
        CELLS,
        (buffer) => [
          picture.texture.createView(),
          { buffer },
          { buffer: cells },
        ],
        Math.ceil((gw * gh) / 32) * 4,
        [Math.ceil(width / 16), Math.ceil(height / 16)],
      ),
    );
  } finally {
    cells.destroy();
  }
  const on = Uint8Array.from({ length: gw * gh }, (_, cell) =>
    (clear[cell >> 5] >>> (cell & 31)) & 1 ? 0 : 1,
  );
  const box = filledBox(on, grid, width, height);
  if (!box) return picture;
  const out = boxOfPicture(device, picture, box);
  closePicture(device, picture);
  return out;
}

/* ---------- filled ---------- */

/** The fill's seed: the layer has none to give. */
const FILL_SEED = 1;

/** Where the clear is (what counts), and what is see-through past it (what might). */
const CLEAR_BOX: PixelTest = {
  name: 'panorama clear box',
  code: /* wgsl */ `
${WGSL_CLEAR}
fn test(c: vec4f, at: vec2u) -> u32 {
  if (is_clear(c.a)) { return 2u; }
  return select(1u, 0u, c.a >= 1.0);
}
`,
};
const HOLE = `${WGSL_CLEAR}
fn hole(c: vec4f) -> bool { return is_clear(c.a); }`;

/** Counts the clear pixels. */
export const CLEAR_PIXELS: CountPass = {
  name: 'panorama clear pixels',
  bins: 1,
  code: `${WGSL_CLEAR}
fn count(color: vec4f) { if (is_clear(color.a)) { tally(0u); } }`,
};

/** Where the clear is, a bit a pixel, a cell of 8 × 8 a thread (`markFilled`). */
const CLEAR_BITS = /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> holes: array<vec2u>;
${WGSL_CLEAR}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(input);
  if (any(id.xy * 8u >= size)) { return; }
  var bits = vec2u(0u);
  for (var k = 0u; k < 64u; k++) {
    let p = id.xy * 8u + vec2u(k & 7u, k >> 3u);
    if (any(p >= size) || !is_clear(textureLoad(input, p, 0).a)) { continue; }
    bits[k >> 5u] |= 1u << (k & 31u);
  }
  holes[id.y * ((size.x + 7u) / 8u) + id.x] = bits;
}
`;

/** `bytes` of a list of bits (`markFilled`) on the GPU, the caller's to destroy. */
const bitsBuffer = (device: GPUDevice, bytes: number) =>
  device.createBuffer({
    label: 'panorama clear bits',
    size: Math.max(16, bytes),
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });

/** Where `picture` is clear, noted before it is filled (`CLEAR_BITS`). */
function clearBitsOf(device: GPUDevice, picture: Picture): GPUBuffer {
  const { cellsW, cellsH } = cellsOf(picture.width, picture.height);
  const holes = bitsBuffer(device, cellsW * cellsH * 8);
  const pipeline = computePipeline(device, 'panorama clear bits', CLEAR_BITS);
  const encoder = device.createCommandEncoder({ label: 'panorama clear bits' });
  const pass = encoder.beginComputePass({ label: 'panorama clear bits' });
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: { buffer: holes } },
      ],
    }),
  );
  pass.dispatchWorkgroups(Math.ceil(cellsW / 16), Math.ceil(cellsH / 16));
  pass.end();
  device.queue.submit([encoder.finish()]);
  return holes;
}

/** The rim of what is filled so far (`rimIn` is its reference) in an area of the picture: `holes` what was clear of all of it, `markFilled`'s bits. */
const RIM = /* wgsl */ `
struct Place { corner: vec2i, size: vec2i }
@group(0) @binding(0) var area: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> holes: array<vec2u>;
@group(0) @binding(2) var rim: texture_storage_2d<r32uint, write>;
@group(0) @binding(3) var<uniform> place: Place;
${WGSL_CLEAR}
fn was_clear(p: vec2i) -> bool {
  let word = holes[(p.y >> 3u) * ((place.size.x + 7) / 8) + (p.x >> 3u)][(p.y >> 2u) & 1];
  return ((word >> u32((p.y & 3) * 8 + (p.x & 7))) & 1u) != 0u;
}
fn is_stitched(p: vec2i) -> bool {
  return all(p >= vec2i(0)) && all(p < place.size) && !was_clear(p);
}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(rim))) { return; }
  let p = vec2i(id.xy) + place.corner;
  let on = was_clear(p) && !is_clear(textureLoad(area, id.xy, 0).a)
    && (is_stitched(p - vec2i(1, 0)) || is_stitched(p + vec2i(1, 0))
      || is_stitched(p - vec2i(0, 1)) || is_stitched(p + vec2i(0, 1)));
  textureStore(rim, id.xy, vec4u(select(0u, 1u, on)));
}
`;

/** The rim in `area`, a picture of `size` as filled so far in the box `around`: 1 a pixel of it, the caller's to destroy. */
function rimOf(
  device: GPUDevice,
  area: Picture,
  around: TileBox,
  size: { width: number; height: number },
  holes: GPUBuffer,
): GPUTexture {
  const { width, height } = area;
  const rim = device.createTexture({
    label: 'panorama fill rim',
    size: [width, height],
    format: 'r32uint',
    usage: TEXTURE.TEXTURE_BINDING | TEXTURE.STORAGE_BINDING,
  });
  const place = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(
    place,
    0,
    new Int32Array([around.x, around.y, size.width, size.height]),
  );
  const pipeline = computePipeline(device, 'panorama fill rim', RIM);
  const encoder = device.createCommandEncoder({ label: 'panorama fill rim' });
  const pass = encoder.beginComputePass({ label: 'panorama fill rim' });
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: area.texture.createView() },
        { binding: 1, resource: { buffer: holes } },
        { binding: 2, resource: rim.createView() },
        { binding: 3, resource: { buffer: place } },
      ],
    }),
  );
  pass.dispatchWorkgroups(Math.ceil(width / 16), Math.ceil(height / 16));
  pass.end();
  device.queue.submit([encoder.finish()]);
  place.destroy();
  return rim;
}

const OPAQUE = /* wgsl */ `
@vertex
fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment
fn shade() -> @location(0) vec4f { return vec4f(1.0); }
`;
const opaquePipelines = new WeakMap<GPUDevice, GPURenderPipeline>();

/** Every pixel of `picture` made opaque where it lies, its colors as they were: only alpha is written. */
function makeOpaque(device: GPUDevice, picture: Picture) {
  let pipeline = opaquePipelines.get(device);
  if (!pipeline) {
    const module = device.createShaderModule({ label: 'opaque', code: OPAQUE });
    pipeline = device.createRenderPipeline({
      label: 'opaque',
      layout: 'auto',
      vertex: { module, entryPoint: 'corner' },
      fragment: {
        module,
        entryPoint: 'shade',
        // GPUColorWrite.ALPHA
        targets: [{ format: PICTURE_FORMAT, writeMask: 8 }],
      },
      primitive: { topology: 'triangle-list' },
    });
    opaquePipelines.set(device, pipeline);
  }
  const encoder = device.createCommandEncoder({ label: 'opaque' });
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: picture.texture.createView(),
        loadOp: 'load',
        storeOp: 'store',
      },
    ],
  });
  pass.setPipeline(pipeline);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
}

/**
 * Fills the clear of `area` (`box` round it, looked for when not given),
 * one picture, where it lies, from the rest of it but where `avoid` is,
 * brings it to what is round it, and makes the area opaque.
 */
async function fillArea(
  device: GPUDevice,
  area: Picture,
  { box, avoid }: { box?: TileBox; avoid?: GPUTexture } = {},
): Promise<void> {
  const clear = box ?? (await testedBoxesOf(device, area, CLEAR_BOX)).sure;
  if (clear) {
    const { width, height } = area;
    const hole = holeOnGpu(device, area, clear, HOLE);
    const part = gpuFill(
      device,
      area,
      clear,
      hole,
      avoid,
      // All of it, `avoid` or not: a rim fills no line of pixels but the
      // two at an edge, where no patch has its middle.
      { x: 0, y: 0, width, height },
      FILL_SEED,
    );
    hole.destroy();
    closePicture(device, part);
  }
  makeOpaque(device, area);
}

/** Fills a piece's `area`, a picture of `size` as filled so far in the box `around`: with `leaves` (`leavesRim`), no patch of it from the rim. */
async function fillPiece(
  device: GPUDevice,
  area: Picture,
  { around, leaves }: FillPiece & { leaves: boolean },
  size: { width: number; height: number },
  holes: GPUBuffer,
) {
  const rim = leaves ? rimOf(device, area, around, size, holes) : undefined;
  try {
    await fillArea(device, area, { avoid: rim });
  } finally {
    rim?.destroy();
  }
}

/** `core` of the panorama in the area of it round there. */
const within = (core: TileBox, around: TileBox): TileBox => ({
  ...core,
  x: core.x - around.x,
  y: core.y - around.y,
});

/** Fills the clear of the panorama `picture` where it lies, whole or a piece at a time (`FILL_CUT`), every pixel of it opaque. */
export async function fillEdgesOf(
  device: GPUDevice,
  picture: Picture,
  cut: FillCut = FILL_CUT,
): Promise<void> {
  const { sure, maybe } = await testedBoxesOf(device, picture, CLEAR_BOX);
  if (!sure) {
    if (maybe) makeOpaque(device, picture);
    return;
  }
  const cores = fillCores(picture, cut);
  if (cores.length === 1) return fillArea(device, picture, { box: sure });
  const clearIn = (boxes: TileBox[]) =>
    Promise.all(
      boxes.map(async (box) => {
        const [count] = await runCountPass(device, CLEAR_PIXELS, picture, box);
        return count;
      }),
    );
  const pieces = fillPieces(picture, await clearIn(cores), cut);
  const clear = await clearIn(pieces.map(({ around }) => around));
  const holes = clearBitsOf(device, picture);
  try {
    for (const [i, piece] of pieces.entries()) {
      const { core, around } = piece;
      const area = boxOfPicture(device, picture, around);
      try {
        const leaves = leavesRim(piece, i, clear[i]);
        await fillPiece(device, area, { ...piece, leaves }, picture, holes);
        const { x, y } = within(core, around);
        const encoder = device.createCommandEncoder({ label: 'fill piece' });
        encoder.copyTextureToTexture(
          { texture: area.texture, origin: [x, y] },
          { texture: picture.texture, origin: [core.x, core.y] },
          [core.width, core.height],
        );
        device.queue.submit([encoder.finish()]);
      } finally {
        closePicture(device, area);
      }
    }
    matchOnGpu(device, picture, holes, cut.whole);
  } finally {
    holes.destroy();
  }
  makeOpaque(device, picture);
}

/**
 * `fillEdgesOf` past memory, the panorama in a plane of `pool`'s, let go:
 * one filled whole put up as one picture, everything else the pool holds
 * on the disk meanwhile; else each piece put up, filled and read back into
 * the plane, and all of it brought to what is round it once more when it
 * is up as one picture. What a fill holds is taken from the pool, so the
 * budget hears of it. The panorama filled, as one picture.
 */
export async function filledPlane(
  device: GPUDevice,
  plane: Plane,
  pool: SpillPool,
  cut: FillCut = FILL_CUT,
): Promise<Picture> {
  const { width, height } = plane;
  const all = { x: 0, y: 0, width, height };
  const cores = fillCores(plane, cut);
  /** `box` of the plane put up for `use`, with what filling it holds taken from the pool meanwhile. */
  const putUp = async <T>(box: TileBox, use: (area: Picture) => Promise<T>) => {
    const bytes = box.width * box.height * FILL_BYTES_A_PIXEL;
    await pool.take(bytes);
    try {
      return await use(await pictureOfBox(device, plane, box, pool));
    } finally {
      pool.done(bytes);
    }
  };
  if (cores.length === 1) {
    return putUp(all, async (picture) => {
      plane.close();
      try {
        await fillEdgesOf(device, picture, cut);
      } catch (error) {
        closePicture(device, picture);
        throw error;
      }
      return picture;
    });
  }
  const { clear, holes } = await clearOf(plane, cores, pool);
  const { cellsW } = cellsOf(width, height);
  const pieces = fillPieces(plane, clear, cut).map((piece, i) => ({
    ...piece,
    leaves: leavesRim(piece, i, markedIn(holes, cellsW, piece.around)),
  }));
  const bits = bitsBuffer(device, holes.byteLength);
  try {
    device.queue.writeBuffer(bits, 0, holes);
    for (const piece of pieces) {
      const { core, around } = piece;
      await putUp(around, async (area) => {
        try {
          await fillPiece(device, area, piece, plane, bits);
          await plane.write(
            await floatsOf(device, area, within(core, around)),
            core,
          );
        } finally {
          closePicture(device, area);
        }
      });
    }
    const picture = await pictureOfBox(device, plane, all, pool);
    plane.close();
    const bytes = matchBytes(width, height, cut.whole);
    await pool.take(bytes);
    try {
      matchOnGpu(device, picture, bits, cut.whole);
      makeOpaque(device, picture);
    } catch (error) {
      closePicture(device, picture);
      throw error;
    } finally {
      pool.done(bytes);
    }
    return picture;
  } finally {
    bits.destroy();
    pool.done(holes.byteLength);
  }
}
