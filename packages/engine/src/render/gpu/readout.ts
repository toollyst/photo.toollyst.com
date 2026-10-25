import {
  DITHER_ACROSS,
  DITHER_BITS,
  DITHER_DOWN,
  DITHER_START,
} from '../../codecs/dither';
import type { FloatPicture } from '../../codecs/float-picture';
import { rowBands } from '../../core/picture-tiles';
import type { Rect } from '../../core/types';
import { canvasOfLevels } from '../canvas';
import { areaPixels, fitSide } from '../copy-sizes';
import { scaledPicture, thumbnailPicture } from './copies';
import { BUFFER, MAP_READ } from './flags';
import {
  closePicture,
  floatsOf,
  type Picture,
  type PictureBox,
  READ_BAND_BYTES,
} from './picture';

/*
 * Worker only. A picture read back off the GPU for what takes it on the
 * CPU: a file's encoder, the agent's measures.
 * - 8 bits (JPEG, WebP, PNG, what a canvas encodes): dithered on the GPU
 *   (`codecs/dither.ts`'s threshold, the R2 sequence at the pixel, an
 *   ordered dither tied to the pixel's place), the very bytes `dither8`
 *   gives, a quarter of the floats' bytes to read back. Cut to 0–1 here
 *   and nowhere before.
 * - 16 and 32 bits: the floats as they are; the 16-bit writers round each
 *   sample to the nearest of 65536 levels (`sample16`), no dither (a step
 *   of 1/65535 is far under what shows).
 * - The agent's `check` and `sample`: floats, so they can say a value is
 *   brighter than white or outside sRGB.
 */

/**
 * The dither threshold and level in WGSL: `ditherThreshold` (as its
 * `DITHER_BITS`-bit step) and `ditherLevelOfBits`, in u32 arithmetic from
 * the float's bits, so no float rounding or fused multiply-add can make
 * a byte other than `dither8`'s.
 */
export const WGSL_DITHER = /* wgsl */ `
fn dither_threshold(p: vec2u) -> u32 {
  let at = ${DITHER_START}u + p.x * ${DITHER_ACROSS}u + p.y * ${DITHER_DOWN}u;
  return at >> ${32 - DITHER_BITS}u;
}
fn dither_level(v: f32, step: u32) -> u32 {
  let bits = bitcast<u32>(v);
  if (bits == 0u || bits > 0x7f800000u) { return 0u; }
  if (bits >= 0x3f800000u) { return 255u; }
  let product = ((bits & 0x7fffffu) | 0x800000u) * 255u;
  let shift = ${150 - DITHER_BITS}u - (bits >> 23u);
  var half = 0u;
  if (shift <= 32u) { half = product >> (shift - 1u); }
  return ((half >> 1u) + (half & 1u) + step) >> ${DITHER_BITS}u;
}
fn dither_levels(c: vec4f, p: vec2u) -> vec4u {
  let t = dither_threshold(p);
  return vec4u(
    dither_level(c.r, t),
    dither_level(c.g, t),
    dither_level(c.b, t),
    dither_level(c.a, t),
  );
}
`;

const DITHER_WGSL = /* wgsl */ `
struct Part {
  x: u32,
  y: u32,
  width: u32,
  height: u32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> bytes: array<u32>;
@group(0) @binding(2) var<uniform> part: Part;
${WGSL_DITHER}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= part.width || id.y >= part.height) { return; }
  let p = vec2u(part.x + id.x, part.y + id.y);
  let k = dither_levels(textureLoad(input, p, 0), p);
  // Little-endian: red is the first byte.
  bytes[id.y * part.width + id.x] = k.r | (k.g << 8u) | (k.b << 16u) | (k.a << 24u);
}
`;

const pipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

function pipelineOf(device: GPUDevice) {
  let pipeline = pipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'dither',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          label: 'dither',
          code: DITHER_WGSL,
        }),
        entryPoint: 'main',
      },
    });
    pipelines.set(device, pipeline);
  }
  return pipeline;
}

const wholeOf = (picture: Picture): PictureBox => ({
  x: 0,
  y: 0,
  width: picture.width,
  height: picture.height,
});

/**
 * The picture's straight RGBA in `box` (all of it by default) as 8-bit
 * levels, dithered at each pixel's place in the picture: what an 8-bit
 * file or a canvas takes. The bytes `dither8` gives the same floats.
 * Dithered and read a band of rows at a time (at most `READ_BAND_BYTES`
 * and what one storage buffer may hold), so no buffer holds a large
 * picture whole; a band's bytes are those it has in the whole, the
 * threshold being the pixel's place in the picture.
 */
export async function ditheredLevelsOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const out = new Uint8ClampedArray(box.width * box.height * 4);
  const rowBytes = box.width * 4;
  const most = Math.min(
    READ_BAND_BYTES,
    device.limits.maxBufferSize,
    device.limits.maxStorageBufferBindingSize,
  );
  const pipeline = pipelineOf(device);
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
    const encoder = device.createCommandEncoder({ label: 'dither' });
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

/** The picture dithered to 8 bits as a bitmap (straight alpha): what a canvas encoder draws. */
export async function ditheredBitmapOf(
  device: GPUDevice,
  picture: Picture,
): Promise<ImageBitmap> {
  return createImageBitmap(
    new ImageData(
      await ditheredLevelsOf(device, picture),
      picture.width,
      picture.height,
    ),
    { premultiplyAlpha: 'none' },
  );
}

/**
 * The picture's floats in `box` (all of it by default), as they are:
 * what a 16- or 32-bit file writer takes (each rounds a sample to its own
 * depth; nothing is dithered).
 */
export async function floatPictureOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<FloatPicture> {
  return {
    width: box.width,
    height: box.height,
    data: await floatsOf(device, picture, box),
  };
}

/**
 * The part of the picture in `area` (0–1 of it) as floats, at most
 * `longestSide` on its long side, for the agent to measure: its own
 * pixels when it fits (values past white and outside sRGB as they are),
 * else drawn smaller (`scaledPicture`). The part's edges are whole pixels
 * (`areaPixels`).
 */
export async function measuredFloatsOf(
  device: GPUDevice,
  picture: Picture,
  area: Rect,
  longestSide: number,
): Promise<FloatPicture> {
  const box = areaPixels(area, picture);
  const size = fitSide(box, longestSide);
  if (size.width === box.width && size.height === box.height) {
    return floatPictureOf(device, picture, box);
  }
  const small = scaledPicture(device, picture, size, box);
  try {
    return await floatPictureOf(device, small);
  } finally {
    closePicture(device, small);
  }
}

/**
 * The picture's thumbnail as a PNG (`encode.ts`'s `thumbnailOf`): fit to
 * 176 px, over `matte` when given, dithered to 8 bits.
 */
export async function thumbnailFileOf(
  device: GPUDevice,
  picture: Picture,
  matte?: string,
): Promise<Blob> {
  const thumbnail = thumbnailPicture(device, picture, matte);
  try {
    const { canvas } = await ditheredCanvasOf(device, thumbnail);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    closePicture(device, thumbnail);
  }
}

/**
 * `box` of the picture (all of it by default) dithered to 8 bits
 * (`ditheredLevelsOf`), as levels and on a canvas of its own: what the
 * browser's encoders take, and a vector file's pictures.
 */
export async function ditheredCanvasOf(
  device: GPUDevice,
  picture: Picture,
  box: PictureBox = wholeOf(picture),
): Promise<{ canvas: OffscreenCanvas; data: ImageData }> {
  const data = new ImageData(
    await ditheredLevelsOf(device, picture, box),
    box.width,
    box.height,
  );
  return { canvas: canvasOfLevels(data), data };
}
