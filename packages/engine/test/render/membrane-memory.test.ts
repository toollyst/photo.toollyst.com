import { afterEach, describe, expect, it, vi } from 'vitest';
import { healedPicture, membraneBytes } from '../../src/render/gpu/membrane';
import {
  emptyPool,
  type Picture,
  pooledPictureBytes,
} from '../../src/render/gpu/picture';
import { workingBytes } from '../../src/render/memory-budget';

/*
 * What bending a copy to meet the picture round it holds
 * (`gpu/membrane.ts`), on a stand-in device that counts what is made:
 * besides the two pictures and the one it gives, no more than a picture
 * and a half of the box, counted in the memory budget while it is made and
 * after (what it worked in waits a moment in the pool for the next,
 * `newStorage`); and no buffer asked for that the GPU can't hold. What it
 * works out is held on a real device (gpu-retouch.spec.ts).
 */

type Made = { label?: string; size: number; destroyed: boolean };

/** A device that counts; `fails` makes its nth pass throw, `most` is the largest buffer. */
function standIn({ fails = Number.POSITIVE_INFINITY, most = 2 ** 31 } = {}) {
  const buffers: Made[] = [];
  const textures: Made[] = [];
  const held = (of: Made[]) =>
    of.reduce((sum, { size, destroyed }) => sum + (destroyed ? 0 : size), 0);
  const seen = { most: 0, untold: 0, passes: 0, submits: 0 };
  const made = (of: Made[], size: number, label?: string) => {
    const entry: Made = { label, size, destroyed: false };
    of.push(entry);
    return Object.assign(entry, {
      destroy() {
        entry.destroyed = true;
      },
    });
  };
  const device = {
    limits: {
      maxTextureDimension2D: 16384,
      maxBufferSize: most,
      maxStorageBufferBindingSize: most,
    },
    queue: {
      writeBuffer() {},
      writeTexture() {},
      submit: () => seen.submits++,
    },
    createBuffer: ({ size, label }: { size: number; label?: string }) =>
      Object.assign(made(buffers, size, label), {
        mapAsync: async () => {},
        getMappedRange: () => new ArrayBuffer(size),
        unmap() {},
      }),
    createTexture({
      size: [width, height],
      format,
    }: {
      size: number[];
      format: string;
    }) {
      const texel = format === 'r8uint' ? 1 : 16;
      return Object.assign(made(textures, width * height * texel), {
        width,
        height,
        format,
        createView: () => ({}),
      });
    },
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup() {
      const now = held(buffers) + held(textures);
      seen.most = Math.max(seen.most, now);
      seen.untold = Math.max(
        seen.untold,
        now - workingBytes() - pooledPictureBytes(),
      );
      seen.passes++;
      if (seen.passes === fails) throw new Error('refused');
      return {};
    },
    createCommandEncoder: () => ({
      beginComputePass: () => ({
        setPipeline() {},
        setBindGroup() {},
        dispatchWorkgroups() {},
        end() {},
      }),
      copyTextureToBuffer() {},
      finish: () => ({}),
    }),
  } as unknown as GPUDevice;
  const left = () => buffers.filter(({ destroyed }) => !destroyed).length;
  return { device, seen, buffers, left };
}

const pictureOf = (width: number, height: number) =>
  ({
    width,
    height,
    texture: { width, height, createView: () => ({}) },
  }) as unknown as Picture;

const heal = (
  { device }: ReturnType<typeof standIn>,
  width: number,
  height: number,
) =>
  healedPicture(
    device,
    pictureOf(width, height),
    pictureOf(width, height),
    new Uint8Array(width * height).fill(1, width, width * 2),
  );

afterEach(() => emptyPool());

describe('what a membrane holds', () => {
  it.each([
    [904, 1604],
    [5404, 3604],
    [6000, 4000],
    [16000, 9],
  ])('is at most a picture and a half of its box: %i × %i', async (w, h) => {
    const stand = standIn();
    const box = w * h * 16;
    expect(await heal(stand, w, h)).toMatchObject({ width: w, height: h });
    // The one it gives is a picture more.
    expect(stand.seen.most - box).toBeLessThanOrEqual(1.5 * box);
    // The hole's bits are a sixteenth of one, its levels' numbers a few KB.
    expect(stand.seen.untold - box).toBeLessThan(box / 16 + 10_000);
    expect(workingBytes()).toBe(0);
    // Its levels alone wait for the next box, and are its.
    expect(pooledPictureBytes()).toBe(membraneBytes(w, h));
    expect(stand.left()).toBe(1);
    await heal(stand, w, h);
    const levels = stand.buffers.filter(({ label }) => label === 'membrane');
    expect(levels).toHaveLength(1);
    emptyPool();
    expect(stand.left()).toBe(0);
  });

  it('is one buffer, however many sizes of box came before', async () => {
    const stand = standIn();
    const levels = () =>
      stand.buffers.filter(({ label }) => label === 'membrane');
    await heal(stand, 1600, 1200);
    // A smaller box works in the larger's.
    await heal(stand, 640, 400);
    await heal(stand, 300, 900);
    expect(levels()).toHaveLength(1);
    expect(pooledPictureBytes()).toBe(membraneBytes(1600, 1200));
    // A larger one takes its place.
    await heal(stand, 2000, 1500);
    expect(levels().map(({ destroyed }) => destroyed)).toEqual([true, false]);
    expect(pooledPictureBytes()).toBe(membraneBytes(2000, 1500));
  });

  it('waits a moment for the next box, and goes when none comes', async () => {
    vi.useFakeTimers();
    try {
      const stand = standIn();
      const levels = () =>
        stand.buffers.filter(({ label }) => label === 'membrane');
      await heal(stand, 640, 400);
      vi.advanceTimersByTime(2000);
      // Asked for again, it waits from then on.
      await heal(stand, 640, 400);
      vi.advanceTimersByTime(2000);
      expect(levels()).toHaveLength(1);
      expect(stand.left()).toBe(1);
      vi.advanceTimersByTime(1500);
      expect(stand.left()).toBe(0);
      expect(pooledPictureBytes()).toBeLessThan(membraneBytes(640, 400));
      // One let go before its time is let go once.
      await heal(stand, 640, 400);
      emptyPool();
      vi.advanceTimersByTime(5000);
      expect(pooledPictureBytes()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is let go when a pass of it fails', async () => {
    for (let nth = 1; ; nth++) {
      const stand = standIn({ fails: nth });
      const made = await heal(stand, 640, 400).catch((error) => {
        expect(String(error)).toContain('refused');
        return null;
      });
      expect(workingBytes(), `pass ${nth}`).toBe(0);
      emptyPool();
      expect(stand.left(), `pass ${nth}`).toBe(0);
      if (made) break;
      expect(nth).toBeLessThan(100);
    }
  });

  it('is asked of no GPU whose buffers hold less', async () => {
    const [w, h] = [640, 400];
    const levels = membraneBytes(w, h);
    const fits = standIn({ most: levels });
    await heal(fits, w, h);
    expect(fits.buffers.map(({ size }) => size)).toContain(levels);
    const past = standIn({ most: levels - 1 });
    await heal(past, w, h);
    expect(past.buffers.every(({ size }) => size < levels)).toBe(true);
    expect(past.seen.passes).toBe(0);
    expect(past.left()).toBe(0);
  });
});
