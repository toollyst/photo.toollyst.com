/*
 * The G5 bench's GPU memory (docs/high-bit-pipeline.md §4): the bytes of
 * every texture and buffer a device makes while metered, and the most it
 * held at once, from what each was made with (the GPU may round up a
 * little). It wraps the device's own `createTexture`, `createBuffer` and
 * what they make's `destroy` for the time it meters, so nothing in the
 * engine changes for it. A texture or buffer never destroyed counts until
 * the end (the texture pool keeps its textures: they are still held).
 */

export type GpuMemory = {
  /** The most bytes held at once, textures and buffers. */
  peakBytes: number;
  /** The most texture bytes held at once. */
  peakTextureBytes: number;
  /** Texture bytes still held. */
  textureBytes: number;
  texturesMade: number;
  peakBufferBytes: number;
  bufferBytes: number;
  buffersMade: number;
  /** Texture formats not in `BYTES_PER_TEXEL`, counted as float pictures. */
  unknownFormats: string[];
};

/** Bytes a texel of the formats the engine makes (and a few near them). */
const BYTES_PER_TEXEL: Record<string, number> = {
  r8unorm: 1,
  r8uint: 1,
  r16float: 2,
  r32float: 4,
  r32uint: 4,
  rg16float: 4,
  rg32float: 8,
  rg32uint: 8,
  rgba8unorm: 4,
  'rgba8unorm-srgb': 4,
  bgra8unorm: 4,
  rgba16float: 8,
  rgba32float: 16,
  rgba32uint: 16,
  depth32float: 4,
};

/** Bytes of a texture made with `descriptor`: every level and sample; an unknown format is added to `unknown`. */
export function textureBytesOf(
  descriptor: GPUTextureDescriptor,
  unknown: string[] = [],
): number {
  const { size, format } = descriptor;
  const [width, height = 1, layers = 1] = Array.isArray(size)
    ? (size as number[])
    : [
        (size as GPUExtent3DDict).width,
        (size as GPUExtent3DDict).height ?? 1,
        (size as GPUExtent3DDict).depthOrArrayLayers ?? 1,
      ];
  let texel = BYTES_PER_TEXEL[format];
  if (texel === undefined) {
    texel = BYTES_PER_TEXEL.rgba32float;
    if (!unknown.includes(format)) unknown.push(format);
  }
  let texels = 0;
  let w = width;
  let h = height;
  for (let level = 0; level < (descriptor.mipLevelCount ?? 1); level++) {
    texels += w * h;
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
  }
  return texels * layers * texel * (descriptor.sampleCount ?? 1);
}

/** Meters what `device` makes until `stop`; `read` gives the bytes so far. */
export function meterDevice(device: GPUDevice) {
  const memory: GpuMemory = {
    peakBytes: 0,
    peakTextureBytes: 0,
    textureBytes: 0,
    texturesMade: 0,
    peakBufferBytes: 0,
    bufferBytes: 0,
    buffersMade: 0,
    unknownFormats: [],
  };
  let metering = true;
  /** Counts `bytes` in until the thing's `destroy` (once). */
  const held = <T extends { destroy(): unknown }>(
    made: T,
    bytes: number,
    kind: 'texture' | 'buffer',
  ) => {
    const key = kind === 'texture' ? 'textureBytes' : 'bufferBytes';
    const peak = kind === 'texture' ? 'peakTextureBytes' : 'peakBufferBytes';
    memory[key] += bytes;
    memory[peak] = Math.max(memory[peak], memory[key]);
    memory.peakBytes = Math.max(
      memory.peakBytes,
      memory.textureBytes + memory.bufferBytes,
    );
    const destroy = made.destroy;
    let gone = false;
    made.destroy = function (this: T) {
      if (!gone && metering) memory[key] -= bytes;
      gone = true;
      return destroy.call(this);
    };
    return made;
  };
  const wrapped = {
    createTexture: (descriptor: GPUTextureDescriptor) => {
      memory.texturesMade++;
      return held(
        createTexture.call(device, descriptor),
        textureBytesOf(descriptor, memory.unknownFormats),
        'texture',
      );
    },
    createBuffer: (descriptor: GPUBufferDescriptor) => {
      memory.buffersMade++;
      return held(
        createBuffer.call(device, descriptor),
        descriptor.size,
        'buffer',
      );
    },
  };
  const own = {
    createTexture: Object.hasOwn(device, 'createTexture'),
    createBuffer: Object.hasOwn(device, 'createBuffer'),
  };
  const { createTexture, createBuffer } = device;
  Object.assign(device, wrapped);
  return {
    read: (): GpuMemory => ({
      ...memory,
      unknownFormats: [...memory.unknownFormats],
    }),
    stop() {
      metering = false;
      for (const name of ['createTexture', 'createBuffer'] as const) {
        if (own[name]) {
          Object.assign(device, {
            [name]: name === 'createTexture' ? createTexture : createBuffer,
          });
        } else {
          delete (device as Partial<GPUDevice>)[name];
        }
      }
    },
  };
}
