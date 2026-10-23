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

/**
 * Pictures let go, kept to be used again by the next picture of their
 * size: making a 384 MB texture (24 MP) and clearing it costs more than the
 * pass that fills it. Kept up to `POOL_BYTES`, the least recently let go
 * leaving first.
 */
const pool = new Map<GPUDevice, Map<string, GPUTexture[]>>();
let pooled: { device: GPUDevice; key: string; texture: GPUTexture }[] = [];
let pooledBytes = 0;
const POOL_BYTES = 1024 ** 3;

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

/** Lets the picture go: kept for the next picture of its size, or freed. */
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
  while (pooledBytes > POOL_BYTES && pooled.length) {
    const oldest = pooled.shift();
    if (!oldest) break;
    const same = pool.get(oldest.device)?.get(oldest.key);
    same?.splice(same.indexOf(oldest.texture), 1);
    pooledBytes -= bytesOf(oldest.texture);
    oldest.texture.destroy();
  }
}

/** Frees every kept picture (memory is short, or the device is gone). */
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

/** The picture's RGBA floats, row by row, as it holds them. */
export async function floatsOf(
  device: GPUDevice,
  picture: Picture,
): Promise<Float32Array> {
  const { width, height } = picture;
  // Rows are copied out 256-byte aligned, then packed.
  const stride = Math.ceil((width * BYTES_PER_PIXEL) / 256) * 256;
  const buffer = device.createBuffer({
    size: stride * height,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const encoder = device.createCommandEncoder();
  encoder.copyTextureToBuffer(
    { texture: picture.texture },
    { buffer, bytesPerRow: stride, rowsPerImage: height },
    [width, height],
  );
  device.queue.submit([encoder.finish()]);
  await buffer.mapAsync(MAP_READ);
  const rows = new Float32Array(buffer.getMappedRange());
  const floats = new Float32Array(width * height * 4);
  const rowFloats = width * 4;
  const strideFloats = stride / 4;
  for (let y = 0; y < height; y++) {
    floats.set(
      rows.subarray(y * strideFloats, y * strideFloats + rowFloats),
      y * rowFloats,
    );
  }
  buffer.unmap();
  buffer.destroy();
  return floats;
}

/** The picture in 8 bits, clipped to 0–1 (what a canvas or an 8-bit file holds). */
export async function bitmapOf(
  device: GPUDevice,
  picture: Picture,
): Promise<ImageBitmap> {
  const floats = await floatsOf(device, picture);
  const bytes = new Uint8ClampedArray(floats.length);
  // Uint8ClampedArray clamps and rounds to the nearest level.
  for (let i = 0; i < floats.length; i++) bytes[i] = floats[i] * 255;
  return createImageBitmap(
    new ImageData(bytes, picture.width, picture.height),
    { premultiplyAlpha: 'none' },
  );
}
