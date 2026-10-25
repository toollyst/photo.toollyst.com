import { rowBands } from '../../core/picture-tiles';
import { onDeviceLost } from './device';
import { BUFFER, MAP_READ, TEXTURE } from './flags';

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
const BYTES_PER_PIXEL = 16;
/** The most a read off the GPU stages at once (and a write puts up at once). */
export const READ_BAND_BYTES = 64 * 1024 * 1024;

/**
 * Pictures let go, kept to be used again by the next picture of their
 * size: making a 384 MB texture (24 MP) and clearing it costs more than the
 * pass that fills it. They count in the engine's one memory budget, and
 * are the first thing let go when it is short (`cache.ts`'s `trim`), the
 * least recently let go first.
 */
const pool = new Map<GPUDevice, Map<string, GPUTexture[]>>();
let pooled: { device: GPUDevice; key: string; texture: GPUTexture }[] = [];
let pooledBytes = 0;
/** Told when the pool grows, to check the budget. */
let onPooled: (() => void) | null = null;

const keyOf = (width: number, height: number) => `${width}x${height}`;
const bytesOf = (texture: GPUTexture) =>
  texture.width * texture.height * BYTES_PER_PIXEL;

/**
 * A picture to write: every pass writes all of one. It may hold an old
 * picture's pixels, so a pass that writes only part of it clears it first.
 */
export function newPicture(
  device: GPUDevice,
  width: number,
  height: number,
): Picture {
  const kept = pool.get(device)?.get(keyOf(width, height))?.pop();
  if (kept) {
    const at = pooled.findIndex((entry) => entry.texture === kept);
    pooled.splice(at, 1);
    pooledBytes -= bytesOf(kept);
    return { texture: kept, width, height };
  }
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

/** Lets the picture go: kept for the next picture of its size. */
export function closePicture(device: GPUDevice, picture: Picture) {
  const { texture, width, height } = picture;
  let sizes = pool.get(device);
  if (!sizes) {
    sizes = new Map();
    pool.set(device, sizes);
  }
  const key = keyOf(width, height);
  const list = sizes.get(key) ?? [];
  list.push(texture);
  sizes.set(key, list);
  pooled.push({ device, key, texture });
  pooledBytes += bytesOf(texture);
  onPooled?.();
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
    same?.splice(same.indexOf(oldest.texture), 1);
    const size = bytesOf(oldest.texture);
    pooledBytes -= size;
    freed += size;
    oldest.texture.destroy();
  }
  return freed;
}

/** Frees every kept picture (the device is gone). */
export function emptyPool() {
  for (const { texture } of pooled) texture.destroy();
  pool.clear();
  pooled = [];
  pooledBytes = 0;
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
  const floats = pixels.data.map((v) => v / 255);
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

const wholeOf = (picture: Picture): PictureBox => ({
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

/** A new picture with the pixels of `picture` in `box` (inside it), exactly. */
export function boxOfPicture(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox,
): Picture {
  const out = newPicture(device, box.width, box.height);
  const encoder = device.createCommandEncoder({ label: 'box of picture' });
  encoder.copyTextureToTexture(
    { texture: picture.texture, origin: [box.x, box.y] },
    { texture: out.texture },
    [box.width, box.height],
  );
  device.queue.submit([encoder.finish()]);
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

/**
 * A copy of `picture` with `box` of it replaced by RGBA floats (row by
 * row, straight alpha, `box`'s size): a part worked out on the CPU put
 * back. A new picture; `picture` is left to the caller.
 */
export function withPart(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox,
  data: Float32Array,
): Picture {
  const out = newPicture(device, picture.width, picture.height);
  const encoder = device.createCommandEncoder({ label: 'with part' });
  encoder.copyTextureToTexture(
    { texture: picture.texture },
    { texture: out.texture },
    [picture.width, picture.height],
  );
  device.queue.submit([encoder.finish()]);
  device.queue.writeTexture(
    { texture: out.texture, origin: [box.x, box.y] },
    data,
    { bytesPerRow: box.width * BYTES_PER_PIXEL, rowsPerImage: box.height },
    [box.width, box.height],
  );
  return out;
}

/**
 * The picture's RGBA in `box` (all of it by default) in 8 bits, clipped to
 * 0–1 and rounded to the nearest level: what a canvas or an 8-bit file
 * holds, and what the 8-bit engine's analyses read.
 */
export async function levelsOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const bytes = new Uint8ClampedArray(box.width * box.height * 4);
  await readRows(device, picture, box, (row, y) => {
    const at = y * row.length;
    // Uint8ClampedArray clamps and rounds to the nearest level.
    for (let i = 0; i < row.length; i++) bytes[at + i] = row[i] * 255;
  });
  return bytes;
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
