import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Stroke } from '../../src/core/types';
import { type HealLimits, healedStrokes } from '../../src/layers/heal/gpu';
import { heal } from '../../src/layers/heal/spec';
import { BUFFER } from '../../src/render/gpu/flags';
import {
  emptyPool,
  type Picture,
  pictureBytes,
  pooledPictureBytes,
} from '../../src/render/gpu/picture';
import { workingBytes } from '../../src/render/memory-budget';
import { forgetStrokeDrawings } from '../../src/render/strokes/stroke-cache';
import { defaultsOf } from '../../src/schema';

/*
 * What the healing brush asks of the GPU and holds (`layers/heal/gpu.ts`),
 * on stand-ins that count what is made: a hundred spots wait for few
 * answers, no more of a 24 MP photo is held at once than told to the
 * memory budget, and all is let go when it is done or fails. What it
 * paints is held on a real device (gpu-retouch.spec.ts).
 */

type Made = { size: number; gone: boolean };

/** A device and canvases that count; the `nth` thing asked of them that can fail (room for pixels, an answer) does. */
function standIn(nth = Number.POSITIVE_INFINITY) {
  const textures: Made[] = [];
  const buffers: Made[] = [];
  const canvases: { width: number; height: number }[] = [];
  const seen = { asked: 0, untold: 0, reads: 0, largestRead: 0, looks: 0 };
  const held = (of: Made[]) =>
    of.reduce((sum, { size, gone }) => sum + (gone ? 0 : size), 0);
  const onGpu = () => held(textures) + held(buffers);
  const all = () =>
    onGpu() +
    canvases.reduce((sum, { width, height }) => sum + width * height * 4, 0);
  const ask = () => {
    if (++seen.asked === nth) throw new Error('refused');
  };
  /** An answer waited for: what is held meanwhile. */
  const wait = () => {
    ask();
    seen.untold = Math.max(
      seen.untold,
      all() - workingBytes() - pooledPictureBytes(),
    );
  };
  const make = (of: Made[], size: number) => {
    const entry: Made = { size, gone: false };
    of.push(entry);
    return Object.assign(entry, {
      destroy() {
        entry.gone = true;
      },
    });
  };
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        public width: number,
        public height: number,
      ) {
        ask();
        canvases.push(this);
      }
      getContext() {
        const given = {
          // Drawn all over: the brush's box is the spot.
          getImageData: (_x: number, _y: number, w: number, h: number) => {
            wait();
            seen.looks++;
            return { data: new Uint8ClampedArray(w * h * 4).fill(255) };
          },
        };
        return new Proxy(given, {
          get: (of, name) =>
            Reflect.get(of, name) ?? (() => ({ addColorStop() {} })),
          set: () => true,
        });
      }
    },
  );
  const device = {
    limits: {
      maxTextureDimension2D: 16384,
      maxBufferSize: 2 ** 31,
      maxStorageBufferBindingSize: 2 ** 31,
    },
    queue: {
      writeBuffer() {},
      writeTexture() {},
      copyExternalImageToTexture() {},
      submit() {},
    },
    createBuffer({
      size,
      usage,
      label,
    }: {
      size: number;
      usage: number;
      label?: string;
    }) {
      if (usage & BUFFER.MAP_READ) ask();
      return Object.assign(make(buffers, size), {
        // The pool keeps one by whose it is.
        label,
        mapAsync: async () => {
          wait();
          seen.reads++;
          seen.largestRead = Math.max(seen.largestRead, size);
        },
        getMappedRange: () => new ArrayBuffer(size),
        unmap() {},
      });
    },
    createTexture({
      size: [width, height],
      format,
    }: {
      size: number[];
      format: string;
    }) {
      ask();
      const bytes = width * height * (format === 'r8uint' ? 1 : 16);
      return Object.assign(make(textures, bytes), {
        width,
        height,
        format,
        createView: () => ({}),
      });
    },
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      beginComputePass: () => ({
        setPipeline() {},
        setBindGroup() {},
        dispatchWorkgroups() {},
        end() {},
      }),
      copyTextureToBuffer() {},
      copyTextureToTexture() {},
      copyBufferToBuffer() {},
      finish: () => ({}),
    }),
  } as unknown as GPUDevice;
  return { device, seen, onGpu };
}

const PHOTO = { width: 6000, height: 4000 };
const BYTES = 38_400_000;

const pictureAt = (size: { width: number; height: number }) =>
  ({
    ...size,
    texture: { ...size, createView: () => ({}) },
  }) as unknown as Picture;

const spot = (size: number, x: number, y: number): Stroke => ({
  erase: false,
  size,
  soft: 30,
  points: [x, y],
});

const GRID = Array.from({ length: 100 }, (_, k) =>
  spot(1, ((k % 10) + 0.5) / 10, (Math.floor(k / 10) + 0.5) / 10),
);

/** Spots, one taken back, one with a source given, one whose source lies off the picture, a large one: every way there is. */
const MIXED: Stroke[] = [
  ...GRID.slice(0, 3),
  { ...spot(2, 0.05, 0.06), erase: true },
  { ...spot(1, 0.5, 0.5), from: { x: 0.6, y: 0.5 } },
  {
    ...spot(1, 0.7, 0.5),
    from: { x: 9, y: 9 },
    fromTransform: { width: 100, height: 100, angle: 20 },
  },
  spot(6, 0.3, 0.4),
];

const healOn = (
  { device }: ReturnType<typeof standIn>,
  strokes: Stroke[],
  size = PHOTO,
  limits: HealLimits = {},
) =>
  healedStrokes(
    pictureAt(size),
    { ...defaultsOf(heal.props), strokes },
    { device, under: null },
    limits,
  );

/** What a pass's numbers and a spot's own few pixels may take untold. */
const SMALL = 100_000;

beforeEach(() => {
  emptyPool();
  forgetStrokeDrawings();
});
afterEach(() => {
  forgetStrokeDrawings();
  emptyPool();
  vi.unstubAllGlobals();
});

describe('what healing asks of the GPU', () => {
  it('is few answers waited for, for a hundred spots of a 24 MP photo', async () => {
    const stand = standIn();
    await healOn(stand, GRID);
    const { reads, looks, largestRead } = stand.seen;
    expect(looks).toBe(1);
    expect(reads).toBeGreaterThan(1);
    expect(reads + looks).toBeLessThan(20);
    expect(largestRead).toBeLessThanOrEqual(BYTES);
  });

  it.each([
    ['a hundred spots', GRID, 7],
    ['one 20 % wide', [spot(20, 0.5, 0.5)], 2],
  ])(
    'is held to a tenth of the photo at once, and told: %s',
    async (_, strokes, reads) => {
      const stand = standIn();
      const made = await healOn(stand, strokes);
      const { seen } = stand;
      expect(seen.reads).toBe(reads);
      expect(seen.largestRead).toBeLessThanOrEqual(BYTES);
      expect(seen.untold).toBeLessThan(pictureBytes(made) + SMALL);
      expect(workingBytes()).toBe(0);
    },
  );

  it.each([
    ['all round a spot read', false, 3],
    ['only the pixels compared', true, 10],
  ])(
    'is let go whatever fails: %s',
    async (_, samples, reads) => {
      const limits = { samples };
      const size = { width: 900, height: 600 };
      const stand = standIn();
      const made = await healOn(stand, MIXED, size, limits);
      const asks = stand.seen.asked;
      expect(stand.seen.reads).toBe(reads);
      expect(asks).toBeGreaterThan(30);
      forgetStrokeDrawings();
      emptyPool();
      // The layer's picture is all that is left.
      expect(stand.onGpu()).toBe(pictureBytes(made));
      for (let nth = 1; nth <= asks; nth++) {
        const failing = standIn(nth);
        await expect(
          healOn(failing, MIXED, size, limits),
          `ask ${nth}`,
        ).rejects.toThrow('refused');
        expect(workingBytes(), `ask ${nth}`).toBe(0);
        forgetStrokeDrawings();
        emptyPool();
        expect(failing.onGpu(), `ask ${nth}`).toBeLessThanOrEqual(
          pictureBytes(made),
        );
      }
    },
    60_000,
  );
});
