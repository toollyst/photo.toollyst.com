import { rowBands } from '../../core/pixels/picture-tiles';
import { isLost, onDeviceLost } from './device';
import { BUFFER, MAP_READ, TEXTURE } from './flags';
import { WGSL_NEAREST_LEVEL } from './levels';

/*
 * Worker only. A picture on the GPU: RGBA, 32-bit float per channel,
 * straight (not premultiplied) alpha, colors in extended sRGB (sRGB's
 * primaries and curve, values free to go below 0 and above 1: brighter
 * than white, or outside sRGB's gamut). Nothing is clipped until a picture
 * leaves the GPU for 8 bits (`bitmapOf`).
 */

export type Picture = {
  texture: GPUTexture;
  width: number;
  height: number;
};

export const PICTURE_FORMAT: GPUTextureFormat = 'rgba32float';
const FLOATS_FORMAT: GPUTextureFormat = 'r32float';
const BYTES_PER_PIXEL = 16;
/** The most a read off the GPU stages at once (and a write puts up at once). */
export const READ_BAND_BYTES = 64 * 1024 * 1024;

/** What a picture's worth of work is held in: a texture, or a buffer a pass works in (`newStorage`). */
type Held = GPUTexture | GPUBuffer;

/**
 * Pictures let go, kept to be used again by the next picture of their
 * size: making a 384 MB texture (24 MP) and clearing it costs more than the
 * pass that fills it. They count in the engine's one memory budget, and
 * are the first thing let go when it is short (`cache.ts`'s `trim`), the
 * least recently let go first.
 */
const pool = new Map<GPUDevice, Map<string, Held[]>>();
let pooled: { device: GPUDevice; key: string; held: Held }[] = [];
let pooledBytes = 0;
/** Told when the pool grows, to check the budget. */
let onPooled: (() => void) | null = null;

const keyOf = (format: GPUTextureFormat, width: number, height: number) =>
  `${format} ${width}x${height}`;
/** A buffer goes by whose it is alone: any size it has serves a smaller one. */
const keyOfHeld = (held: Held) =>
  'width' in held ? keyOf(held.format, held.width, held.height) : held.label;
const bytesOf = (held: Held) =>
  'width' in held
    ? held.width *
      held.height *
      (held.format === FLOATS_FORMAT ? 4 : BYTES_PER_PIXEL)
    : held.size;

/** What was let go under `key`, if the pool has one: what its key names. */
function fromPool<T extends Held>(
  device: GPUDevice,
  key: string,
): T | undefined {
  const kept = pool.get(device)?.get(key)?.pop();
  if (!kept) return undefined;
  const at = pooled.findIndex((entry) => entry.held === kept);
  pooled.splice(at, 1);
  pooledBytes -= bytesOf(kept);
  return kept as T;
}

/** Keeps `held` for the next of its kind and size (gone with a lost device). */
function toPool(device: GPUDevice, held: Held) {
  if (isLost(device)) {
    held.destroy();
    return;
  }
  let sizes = pool.get(device);
  if (!sizes) {
    sizes = new Map();
    pool.set(device, sizes);
  }
  const key = keyOfHeld(held);
  const list = sizes.get(key) ?? [];
  list.push(held);
  sizes.set(key, list);
  pooled.push({ device, key, held });
  pooledBytes += bytesOf(held);
  onPooled?.();
}

/**
 * A picture to write: every pass writes all of one. It may hold an old
 * picture's pixels, so a pass that writes only part of it clears it first.
 */
export function newPicture(
  device: GPUDevice,
  width: number,
  height: number,
): Picture {
  const kept = fromPool<GPUTexture>(
    device,
    keyOf(PICTURE_FORMAT, width, height),
  );
  if (kept) return { texture: kept, width, height };
  // A texture the GPU refuses is only logged and reads back clear: say so
  // instead. Until tiling lands the GPU's side is the limit
  // (high-bit-pipeline.md §3), never ours to keep.
  const side = device.limits.maxTextureDimension2D;
  if (width > side || height > side) {
    throw new Error(
      `This picture is too large for the GPU engine yet: ${width} × ${height} px, over ${side} px a side.`,
    );
  }
  const texture = device.createTexture({
    size: [width, height],
    format: PICTURE_FORMAT,
    usage:
      TEXTURE.TEXTURE_BINDING |
      TEXTURE.STORAGE_BINDING |
      TEXTURE.COPY_SRC |
      TEXTURE.COPY_DST |
      TEXTURE.RENDER_ATTACHMENT,
  });
  return { texture, width, height };
}

/** Lets the picture go: kept for the next picture of its size (gone with a lost device). */
export function closePicture(device: GPUDevice, picture: Picture) {
  toPool(device, picture.texture);
}

/**
 * One float a pixel to write (a weight, a level of one), kept and used
 * again as pictures are: it may hold an old one's floats.
 */
export function newFloats(
  device: GPUDevice,
  width: number,
  height: number,
): GPUTexture {
  return (
    fromPool<GPUTexture>(device, keyOf(FLOATS_FORMAT, width, height)) ??
    device.createTexture({
      size: [width, height],
      format: FLOATS_FORMAT,
      usage:
        TEXTURE.TEXTURE_BINDING |
        TEXTURE.STORAGE_BINDING |
        TEXTURE.COPY_SRC |
        TEXTURE.COPY_DST,
    })
  );
}

/** Lets floats made by `newFloats` go: kept for the next of their size. */
export function closeFloats(device: GPUDevice, texture: GPUTexture) {
  toPool(device, texture);
}

/**
 * How long a buffer waits to be asked for again: a value dragged asks at
 * once, and what the person does next needs the room more than it does
 * (400 MB for most of a 24 MP photo, on a machine of 8 GB).
 */
const STORAGE_WAITS_MS = 3000;
const waits = new Map<GPUBuffer, ReturnType<typeof setTimeout>>();

/**
 * A buffer for passes to work in, of `size` bytes or more, `label` saying
 * whose. One is kept for each `label` for a moment and used again, whatever
 * size is asked next: it may hold an old one's bytes. One too small goes
 * before a larger is made, so boxes of many sizes never leave a buffer each
 * behind.
 */
export function newStorage(
  device: GPUDevice,
  label: string,
  size: number,
): GPUBuffer {
  const kept = fromPool<GPUBuffer>(device, label);
  if (kept) {
    clearTimeout(waits.get(kept));
    waits.delete(kept);
    if (kept.size >= size) return kept;
    kept.destroy();
  }
  return device.createBuffer({ label, size, usage: BUFFER.STORAGE });
}

/** Lets a buffer made by `newStorage` go: kept a moment for the next `label` asks for. */
export function closeStorage(device: GPUDevice, buffer: GPUBuffer) {
  toPool(device, buffer);
  waits.set(
    buffer,
    setTimeout(() => {
      waits.delete(buffer);
      // Gone already when memory was short, or with its device.
      if (pooled.some(({ held }) => held === buffer)) {
        fromPool(device, buffer.label);
        buffer.destroy();
      }
    }, STORAGE_WAITS_MS),
  );
}

/** Runs `listener` whenever a picture joins the pool. */
export function whenPooled(listener: () => void) {
  onPooled = listener;
}

/** Bytes of pictures kept in the pool. */
export function pooledPictureBytes(): number {
  return pooledBytes;
}

/**
 * Frees kept pictures, the least recently let go first, until `bytes` are
 * freed (memory is short); returns how many were.
 */
export function letGoPooledPictures(bytes: number): number {
  let freed = 0;
  while (freed < bytes && pooled.length) {
    const oldest = pooled.shift();
    if (!oldest) break;
    const same = pool.get(oldest.device)?.get(oldest.key);
    same?.splice(same.indexOf(oldest.held), 1);
    const size = bytesOf(oldest.held);
    pooledBytes -= size;
    freed += size;
    oldest.held.destroy();
  }
  return freed;
}

/** Frees every kept picture (of `lost` alone when given: that device is gone). */
export function emptyPool(lost?: GPUDevice) {
  const going = lost ? pooled.filter((entry) => entry.device === lost) : pooled;
  for (const { held } of going) {
    held.destroy();
    pooledBytes -= bytesOf(held);
  }
  pooled = lost ? pooled.filter((entry) => entry.device !== lost) : [];
  if (lost) pool.delete(lost);
  else pool.clear();
  if (!lost) pooledBytes = 0;
}

onDeviceLost(emptyPool);

/** An 8-bit bitmap (a decoded file, a canvas drawing) on the GPU, unchanged. */
export function pictureOfBitmap(
  device: GPUDevice,
  bitmap: ImageBitmap | OffscreenCanvas,
): Picture {
  const picture = newPicture(device, bitmap.width, bitmap.height);
  device.queue.copyExternalImageToTexture(
    { source: bitmap },
    { texture: picture.texture, premultipliedAlpha: false },
    [bitmap.width, bitmap.height],
  );
  return picture;
}

/** RGBA floats (row by row, straight alpha) on the GPU. */
export function pictureOfFloats(
  device: GPUDevice,
  width: number,
  height: number,
  data: Float32Array,
): Picture {
  const picture = newPicture(device, width, height);
  device.queue.writeTexture(
    { texture: picture.texture },
    data,
    { bytesPerRow: width * BYTES_PER_PIXEL, rowsPerImage: height },
    [width, height],
  );
  return picture;
}

/** A picture of levels (0–255, straight, unrounded: what the CPU parts work on) on the GPU. */
export function pictureOfLevels(
  device: GPUDevice,
  pixels: { width: number; height: number; data: Float32Array },
): Picture {
  const { data } = pixels;
  const floats = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) floats[i] = data[i] / 255;
  return pictureOfFloats(device, pixels.width, pixels.height, floats);
}

/** A part of a picture in pixels. */
export type PictureBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * Reads the picture's RGBA floats in `box` (all of it by default) off the
 * GPU and hands each row to `row` (its floats, its row index in `box`).
 */
async function readRows(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox,
  row: (floats: Float32Array, y: number) => void,
) {
  const { width, height } = box;
  // Rows are copied out 256-byte aligned, a band at a time: a 16384 px
  // square is 4 GiB, past what one buffer may hold.
  const stride = Math.ceil((width * BYTES_PER_PIXEL) / 256) * 256;
  const most = Math.min(device.limits.maxBufferSize, READ_BAND_BYTES);
  for (const band of rowBands(height, stride, most)) {
    const buffer = device.createBuffer({
      size: stride * band.rows,
      usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
    });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer(
      { texture: picture.texture, origin: [box.x, box.y + band.y] },
      { buffer, bytesPerRow: stride, rowsPerImage: band.rows },
      [width, band.rows],
    );
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(MAP_READ);
    const rows = new Float32Array(buffer.getMappedRange());
    const rowFloats = width * 4;
    const strideFloats = stride / 4;
    for (let y = 0; y < band.rows; y++) {
      row(
        rows.subarray(y * strideFloats, y * strideFloats + rowFloats),
        band.y + y,
      );
    }
    buffer.unmap();
    buffer.destroy();
  }
}

/** All of a picture, as a box. */
export const wholeOf = (picture: Picture): PictureBox => ({
  x: 0,
  y: 0,
  width: picture.width,
  height: picture.height,
});

/** The picture's RGBA floats in `box` (all of it by default), row by row, as it holds them. */
export async function floatsOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<Float32Array> {
  const floats = new Float32Array(box.width * box.height * 4);
  await readRows(device, picture, box, (row, y) =>
    floats.set(row, y * row.length),
  );
  return floats;
}

/**
 * Runs `use` on the picture's rows of RGBA floats as it holds them (row y
 * at `rows[y]`, `width` × 4 long), read off the GPU and used where they
 * land, no copy made: every band read at once and kept until `use` is
 * done. For CPU work that reads the whole picture, in any order.
 */
export async function withRows<T>(
  device: GPUDevice,
  picture: Picture,
  use: (rows: Float32Array[]) => T,
): Promise<T> {
  const { width, height } = picture;
  const stride = Math.ceil((width * BYTES_PER_PIXEL) / 256) * 256;
  const most = Math.min(device.limits.maxBufferSize, READ_BAND_BYTES);
  const bands = rowBands(height, stride, most).map((band) => ({
    ...band,
    buffer: device.createBuffer({
      size: stride * band.rows,
      usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
    }),
  }));
  try {
    const encoder = device.createCommandEncoder({ label: 'rows' });
    for (const { y, rows, buffer } of bands) {
      encoder.copyTextureToBuffer(
        { texture: picture.texture, origin: [0, y] },
        { buffer, bytesPerRow: stride, rowsPerImage: rows },
        [width, rows],
      );
    }
    device.queue.submit([encoder.finish()]);
    await Promise.all(bands.map(({ buffer }) => buffer.mapAsync(MAP_READ)));
    const rows: Float32Array[] = [];
    const strideFloats = stride / 4;
    for (const band of bands) {
      const floats = new Float32Array(band.buffer.getMappedRange());
      for (let y = 0; y < band.rows; y++) {
        const at = y * strideFloats;
        rows.push(floats.subarray(at, at + width * 4));
      }
    }
    return use(rows);
  } finally {
    for (const { buffer } of bands) buffer.destroy();
  }
}

/**
 * `part` copied into `picture` with its corner at (`x`, `y`): for a
 * picture its maker is still building (a layer painting stroke by
 * stroke), never one handed in.
 */
export function copyInto(
  device: GPUDevice,
  part: Picture,
  picture: Picture,
  x: number,
  y: number,
) {
  const encoder = device.createCommandEncoder({ label: 'copy into' });
  encoder.copyTextureToTexture(
    { texture: part.texture },
    { texture: picture.texture, origin: [x, y] },
    [part.width, part.height],
  );
  device.queue.submit([encoder.finish()]);
}

/** New pictures with the pixels of `picture` in each of `boxes` (inside it), exactly. */
export function boxesOfPicture(
  device: GPUDevice,
  picture: Picture,
  boxes: readonly PictureBox[],
): Picture[] {
  const out: Picture[] = [];
  try {
    const encoder = device.createCommandEncoder({ label: 'box of picture' });
    for (const { x, y, width, height } of boxes) {
      const made = newPicture(device, width, height);
      out.push(made);
      encoder.copyTextureToTexture(
        { texture: picture.texture, origin: [x, y] },
        { texture: made.texture },
        [width, height],
      );
    }
    device.queue.submit([encoder.finish()]);
    return out;
  } catch (error) {
    for (const made of out) closePicture(device, made);
    throw error;
  }
}

/** A new picture with the pixels of `picture` in `box` (inside it), exactly. */
export function boxOfPicture(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox,
): Picture {
  const [out] = boxesOfPicture(device, picture, [box]);
  return out;
}

/** A new picture with `picture`'s pixels, exactly: what a layer keeps of what it drew. */
export function copyOfPicture(device: GPUDevice, picture: Picture): Picture {
  const out = newPicture(device, picture.width, picture.height);
  copyInto(device, picture, out, 0, 0);
  return out;
}

/** The memory a picture holds on the GPU. */
export const pictureBytes = (picture: Picture) =>
  picture.width * picture.height * BYTES_PER_PIXEL;

/** Bytes a row of `width` pixels takes in a buffer textures are copied to and from. */
const rowStride = (width: number) =>
  Math.ceil((width * BYTES_PER_PIXEL) / 256) * 256;

/** Bytes `boxes` take in one buffer, their rows as copies need them: what `floatsOfParts` reads. */
export const boxesBytes = (boxes: readonly PictureBox[]) =>
  boxes.reduce((sum, { width, height }) => sum + rowStride(width) * height, 0);

/** `floatsOf` each of `parts`, a box of a picture each, all read off the GPU at once. */
export async function floatsOfParts(
  device: GPUDevice,
  parts: readonly { picture: Picture; box: PictureBox }[],
): Promise<Float32Array[]> {
  const size = boxesBytes(parts.map(({ box }) => box));
  if (!size) return [];
  if (size > device.limits.maxBufferSize) {
    const out: Float32Array[] = [];
    for (const { picture, box } of parts) {
      out.push(await floatsOf(device, picture, box));
    }
    return out;
  }
  const buffer = device.createBuffer({
    size,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  try {
    const encoder = device.createCommandEncoder({ label: 'boxes read' });
    let offset = 0;
    const starts = parts.map(({ picture, box: { x, y, width, height } }) => {
      const start = offset;
      const bytesPerRow = rowStride(width);
      encoder.copyTextureToBuffer(
        { texture: picture.texture, origin: [x, y] },
        { buffer, offset, bytesPerRow, rowsPerImage: height },
        [width, height],
      );
      offset += bytesPerRow * height;
      return start / 4;
    });
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(MAP_READ);
    const all = new Float32Array(buffer.getMappedRange());
    return parts.map(({ box: { width, height } }, i) => {
      const floats = new Float32Array(width * height * 4);
      const row = rowStride(width) / 4;
      for (let y = 0; y < height; y++) {
        const from = starts[i] + y * row;
        floats.set(all.subarray(from, from + width * 4), y * width * 4);
      }
      return floats;
    });
  } finally {
    buffer.destroy();
  }
}

/** `floatsOf` each of `boxes` of one picture, all read off the GPU at once. */
export const floatsOfBoxes = (
  device: GPUDevice,
  picture: Picture,
  boxes: readonly PictureBox[],
): Promise<Float32Array[]> =>
  floatsOfParts(
    device,
    boxes.map((box) => ({ picture, box })),
  );

/**
 * A copy of `picture` with `parts` of it replaced by RGBA floats (row by
 * row, straight alpha, each its box's size): what was worked out on the
 * CPU put back. A new picture; `picture` is left to the caller.
 */
export function withParts(
  device: GPUDevice,
  picture: Picture,
  parts: readonly { box: PictureBox; data: Float32Array }[],
): Picture {
  const out = copyOfPicture(device, picture);
  for (const { box, data } of parts) {
    device.queue.writeTexture(
      { texture: out.texture, origin: [box.x, box.y] },
      data,
      { bytesPerRow: box.width * BYTES_PER_PIXEL, rowsPerImage: box.height },
      [box.width, box.height],
    );
  }
  return out;
}

/**
 * How a picture is made 8 bits on the GPU: WGSL
 * `fn levels(c: vec4f, p: vec2u) -> vec4u`, the four levels (0–255) of
 * the color `c` at `p`, its place in the whole picture.
 */
export type LevelReadout = { name: string; code: string };

const LEVELS_WGSL = (levels: LevelReadout) => /* wgsl */ `
struct Part {
  x: u32,
  y: u32,
  width: u32,
  height: u32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> bytes: array<u32>;
@group(0) @binding(2) var<uniform> part: Part;
${levels.code}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= part.width || id.y >= part.height) { return; }
  let p = vec2u(part.x + id.x, part.y + id.y);
  let k = levels(textureLoad(input, p, 0), p);
  // Little-endian: red is the first byte.
  bytes[id.y * part.width + id.x] = k.r | (k.g << 8u) | (k.b << 16u) | (k.a << 24u);
}
`;

const levelPipelines = new WeakMap<
  GPUDevice,
  Map<string, GPUComputePipeline>
>();

function levelPipelineOf(device: GPUDevice, levels: LevelReadout) {
  let made = levelPipelines.get(device);
  if (!made) {
    made = new Map();
    levelPipelines.set(device, made);
  }
  let pipeline = made.get(levels.code);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: levels.name,
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          label: levels.name,
          code: LEVELS_WGSL(levels),
        }),
        entryPoint: 'main',
      },
    });
    made.set(levels.code, pipeline);
  }
  return pipeline;
}

/**
 * The picture's RGBA in `box` (all of it by default) made 8 bits on the
 * GPU by `levels`, a quarter of the floats' bytes read back. Made and
 * read a band of rows at a time (at most `READ_BAND_BYTES` and what one
 * storage buffer may hold), so no buffer holds a large picture whole.
 */
export async function levelsBy(
  device: GPUDevice,
  picture: Picture,
  levels: LevelReadout,
  box: PictureBox = wholeOf(picture),
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const out = new Uint8ClampedArray(box.width * box.height * 4);
  const rowBytes = box.width * 4;
  const most = Math.min(
    READ_BAND_BYTES,
    device.limits.maxBufferSize,
    device.limits.maxStorageBufferBindingSize,
  );
  const pipeline = levelPipelineOf(device, levels);
  const view = picture.texture.createView();
  for (const band of rowBands(box.height, rowBytes, most)) {
    const size = rowBytes * band.rows;
    const storage = device.createBuffer({
      size,
      usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
    });
    const read = device.createBuffer({
      size,
      usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
    });
    const uniform = device.createBuffer({
      size: 16,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    device.queue.writeBuffer(
      uniform,
      0,
      new Uint32Array([box.x, box.y + band.y, box.width, band.rows]),
    );
    const encoder = device.createCommandEncoder({ label: levels.name });
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: view },
          { binding: 1, resource: { buffer: storage } },
          { binding: 2, resource: { buffer: uniform } },
        ],
      }),
    );
    pass.dispatchWorkgroups(
      Math.ceil(box.width / 16),
      Math.ceil(band.rows / 16),
    );
    pass.end();
    encoder.copyBufferToBuffer(storage, 0, read, 0, size);
    device.queue.submit([encoder.finish()]);
    try {
      await read.mapAsync(MAP_READ);
      out.set(new Uint8Array(read.getMappedRange()), band.y * rowBytes);
    } finally {
      read.destroy();
      storage.destroy();
      uniform.destroy();
    }
  }
  return out;
}

const NEAREST: LevelReadout = {
  name: 'nearest levels',
  code: /* wgsl */ `
${WGSL_NEAREST_LEVEL}
fn levels(c: vec4f, p: vec2u) -> vec4u {
  return vec4u(nearest_level(c.r), nearest_level(c.g), nearest_level(c.b), nearest_level(c.a));
}
`,
};

/**
 * The picture's RGBA in `box` (all of it by default) in 8 bits, clipped to
 * 0–1 and rounded to the nearest level: what a canvas or an 8-bit file
 * holds, and what the 8-bit engine's analyses read. Made on the GPU, the
 * very bytes a Uint8ClampedArray stores for the floats (`levels.ts`).
 */
export function levelsOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  return levelsBy(device, picture, NEAREST, box);
}

/** The picture in 8 bits, clipped to 0–1 (what a canvas or an 8-bit file holds). */
export async function bitmapOf(
  device: GPUDevice,
  picture: Picture,
): Promise<ImageBitmap> {
  return createImageBitmap(
    new ImageData(
      await levelsOf(device, picture),
      picture.width,
      picture.height,
    ),
    { premultiplyAlpha: 'none' },
  );
}
