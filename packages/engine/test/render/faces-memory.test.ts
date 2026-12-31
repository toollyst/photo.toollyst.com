import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Affine, IDENTITY_AFFINE } from '../../src/core/place/affine';
import type { Face } from '../../src/render/face-pages';
import { layFaces } from '../../src/render/gpu/faces';
import {
  emptyPool,
  type Picture,
  pictureBytes,
  pooledPictureBytes,
} from '../../src/render/gpu/picture';
import { workingBytes } from '../../src/render/memory-budget';

/*
 * What laying a 3D object's faces holds (`gpu/faces.ts`), on stand-ins that
 * count what is made: besides the picture they are laid on, less than one
 * more, told to the memory budget while it is held, and let go when it is
 * done or fails. What it draws is held on a real device (gpu-parity.spec.ts).
 */

type Made = { size: number; gone: boolean; page?: boolean };

/** A device and canvases that count; the `nth` thing asked of them fails. */
function standIn(nth = Number.POSITIVE_INFINITY) {
  const made: Made[] = [];
  const canvases: { width: number; height: number }[] = [];
  const seen = { most: 0, untold: 0, asked: 0, laid: 0 };
  const held = () =>
    made.reduce((sum, { size, gone }) => sum + (gone ? 0 : size), 0) +
    canvases.reduce((sum, { width, height }) => sum + width * height * 4, 0);
  const ask = () => {
    const now = held();
    seen.most = Math.max(seen.most, now);
    seen.untold = Math.max(
      seen.untold,
      now - workingBytes() - pooledPictureBytes(),
    );
    if (++seen.asked === nth) throw new Error('refused');
  };
  const make = (size: number) => {
    ask();
    const entry: Made = { size, gone: false };
    made.push(entry);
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
        return new Proxy({}, { get: () => () => {}, set: () => true });
      }
    },
  );
  const pass = {
    setPipeline() {},
    setBindGroup() {},
    setVertexBuffer() {},
    dispatchWorkgroups() {},
    draw: () => seen.laid++,
    end() {},
  };
  const device = {
    limits: { maxTextureDimension2D: 16384 },
    features: new Set(['float32-blendable']),
    queue: { writeBuffer: ask, copyExternalImageToTexture: ask, submit: ask },
    createBuffer: ({ size }: { size: number }) => make(size),
    createTexture: ({
      size: [width, height],
      format,
    }: {
      size: number[];
      format: string;
    }) =>
      Object.assign(make(width * height * (format === 'rgba8unorm' ? 4 : 16)), {
        width,
        height,
        format,
        page: format === 'rgba8unorm',
        createView: () => ({}),
      }),
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      beginComputePass: () => pass,
      beginRenderPass: () => pass,
      copyTextureToTexture() {},
      finish: () => ({}),
    }),
  } as unknown as GPUDevice;
  const pages = () => made.filter(({ page, gone }) => page && !gone).length;
  return { device, seen, held, pages };
}

const SIZE = { width: 6000, height: 4000 };
const picture = {
  ...SIZE,
  texture: { ...SIZE, createView: () => ({}) },
} as unknown as Picture;

/** Sheets over nearly all of the picture, more than a page holds. */
const FACES: Face[] = Array.from({ length: 3 }, (_, i) => ({
  loops: [
    [
      { x: 10 * i, y: 20 },
      { x: 5800, y: 20 + i },
      { x: 5900, y: 3900 },
      { x: 30, y: 3900 },
      { x: 2000, y: 2000 },
    ],
  ],
  color: '#804020',
  hair: 0.5,
}));

const lay = (device: GPUDevice, clear: boolean, at: Affine = IDENTITY_AFFINE) =>
  layFaces(device, picture, clear, FACES, at);

beforeEach(() => emptyPool());
afterEach(() => {
  emptyPool();
  vi.unstubAllGlobals();
});

describe('what laying faces holds', () => {
  it.each([true, false])(
    'is less than a picture, and told (over a clear one: %s)',
    (clear) => {
      const { device, seen, held } = standIn();
      lay(device, clear);
      expect(seen.laid).toBeGreaterThan(3);
      expect(seen.most).toBeLessThan(pictureBytes(picture));
      // The cells of a page and a pass's few numbers are not told: some KB.
      expect(seen.untold).toBeLessThan(10_000);
      expect(workingBytes()).toBe(0);
      // The bands it made straight again wait in the pool.
      expect(held()).toBe(pooledPictureBytes());
      emptyPool();
      expect(held()).toBe(0);
    },
  );

  it('is let go whatever fails', () => {
    const { device, seen } = standIn();
    lay(device, false);
    const asks = seen.asked;
    emptyPool();
    expect(asks).toBeGreaterThan(20);
    for (let nth = 1; nth <= asks; nth++) {
      const stand = standIn(nth);
      expect(() => lay(stand.device, false), `ask ${nth}`).toThrow('refused');
      expect(workingBytes(), `ask ${nth}`).toBe(0);
      expect(stand.pages(), `ask ${nth}`).toBe(0);
      emptyPool();
    }
  });

  it('is nothing for faces off the picture', () => {
    const { device, seen } = standIn();
    lay(device, true, [1, 0, 0, 1, 9000, 0]);
    expect(seen.asked).toBe(0);
  });
});
