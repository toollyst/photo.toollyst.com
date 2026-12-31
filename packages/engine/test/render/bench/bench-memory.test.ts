import { describe, expect, it } from 'vitest';

import {
  meterDevice,
  textureBytesOf,
} from '../../../src/render/bench/bench-memory';

/*
 * The G5 bench's GPU memory (docs/high-bit-pipeline.md §4): every texture
 * and buffer the device makes while it is metered, the most held at once,
 * and the device left as it was.
 */

/** A stand-in for a GPU device: textures and buffers that can be destroyed. */
function fakeDevice() {
  const made = { textures: 0, buffers: 0 };
  const device = {
    createTexture(descriptor: GPUTextureDescriptor) {
      made.textures++;
      return { descriptor, destroy() {} } as unknown as GPUTexture;
    },
    createBuffer(descriptor: GPUBufferDescriptor) {
      made.buffers++;
      return { size: descriptor.size, destroy() {} } as unknown as GPUBuffer;
    },
  };
  return { device: device as unknown as GPUDevice, made };
}

const picture = (width: number, height: number): GPUTextureDescriptor => ({
  size: [width, height],
  format: 'rgba32float',
  usage: 0,
});

describe('textureBytesOf', () => {
  it('counts a float picture at 16 bytes a pixel', () => {
    expect(textureBytesOf(picture(6000, 4000))).toBe(384_000_000);
  });

  it('reads the size as a list or an object, with layers', () => {
    expect(
      textureBytesOf({
        size: { width: 10, height: 10, depthOrArrayLayers: 3 },
        format: 'rgba8unorm',
        usage: 0,
      }),
    ).toBe(1200);
    expect(
      textureBytesOf({ size: [10], format: 'depth32float', usage: 0 }),
    ).toBe(40);
  });

  it('adds every smaller level and every sample', () => {
    expect(
      textureBytesOf({
        size: [4, 4],
        format: 'r8unorm',
        usage: 0,
        mipLevelCount: 3,
      }),
    ).toBe(16 + 4 + 1);
    expect(
      textureBytesOf({
        size: [4, 4],
        format: 'rgba16float',
        usage: 0,
        sampleCount: 4,
      }),
    ).toBe(4 * 4 * 8 * 4);
  });

  it('counts a format it does not know as a float picture, and says so', () => {
    const unknown: string[] = [];
    expect(
      textureBytesOf(
        { size: [2, 2], format: 'astc-4x4-unorm', usage: 0 },
        unknown,
      ),
    ).toBe(64);
    expect(unknown).toEqual(['astc-4x4-unorm']);
  });
});

describe('meterDevice', () => {
  it('holds the most bytes made at once, less what was destroyed', () => {
    const { device } = fakeDevice();
    const meter = meterDevice(device);
    const a = device.createTexture(picture(100, 100));
    const b = device.createTexture(picture(100, 100));
    a.destroy();
    a.destroy();
    const buffer = device.createBuffer({ size: 1000, usage: 0 });
    device.createTexture(picture(10, 10));
    buffer.destroy();
    expect(meter.read()).toEqual({
      // The two pictures: the buffer came when one was gone.
      peakBytes: 320_000,
      peakTextureBytes: 320_000,
      textureBytes: 161_600,
      texturesMade: 3,
      peakBufferBytes: 1000,
      bufferBytes: 0,
      buffersMade: 1,
      unknownFormats: [],
    });
    b.destroy();
    expect(meter.read().textureBytes).toBe(1600);
    meter.stop();
  });

  it('gives the device back as it was', () => {
    const { device, made } = fakeDevice();
    const meter = meterDevice(device);
    meter.stop();
    device.createTexture(picture(10, 10));
    expect(made.textures).toBe(1);
    expect(meter.read().texturesMade).toBe(0);
  });
});
