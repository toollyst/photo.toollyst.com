import { afterEach, describe, expect, it } from 'vitest';
import { textureBytesOf } from '../../src/render/bench/bench-memory';
import { builtInPatternPicture } from '../../src/render/gpu/paint/paint';
import { emptyPool } from '../../src/render/gpu/picture';
import { workingBytes } from '../../src/render/memory-budget';
import { patternPlace } from '../../src/style/paint';

/*
 * What a built-in pattern's tile holds (`gpu/paint/paint.ts`), on a stand-in
 * device that counts: a byte a pixel in memory and one on the GPU, told to
 * the budget while the pattern is painted, on pictures larger than the
 * machines here hold (a repeat as large as their shorter side). It was 16
 * bytes a pixel on the GPU and 20 in memory.
 */

/** A device that counts textures; its `nth` call fails. */
function standIn(nth = Number.POSITIVE_INFINITY) {
  const tiles: { bytes: number; gone: boolean }[] = [];
  let asked = 0;
  let told = 0;
  const ask = () => {
    told = Math.max(told, workingBytes());
    if (++asked === nth) throw new Error('refused');
  };
  const device = {
    limits: { maxTextureDimension2D: 16384 },
    queue: { writeBuffer: ask, writeTexture: ask, submit: ask },
    createBuffer: () => {
      ask();
      return { destroy() {} };
    },
    createTexture(descriptor: GPUTextureDescriptor) {
      ask();
      const [width, height] = descriptor.size as number[];
      const entry = { bytes: textureBytesOf(descriptor), gone: false };
      if (descriptor.format === 'r8unorm') tiles.push(entry);
      return {
        width,
        height,
        format: descriptor.format,
        createView: () => ({}),
        destroy() {
          entry.gone = true;
        },
      };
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
      finish: () => ({}),
    }),
  } as unknown as GPUDevice;
  return { device, tiles, asks: () => asked, told: () => told };
}

const painted = (device: GPUDevice, width: number, height: number) => {
  const side = Math.min(width, height);
  return builtInPatternPicture(
    device,
    { name: 'stripes', side, color: '#102030', background: 'transparent' },
    patternPlace(side, 20, { x: 0, y: 0 }, side),
    width,
    height,
  );
};

afterEach(() => emptyPool());

describe('what a built-in pattern’s tile holds', () => {
  it.each([
    ['24 MP', 6000, 4000],
    ['100 MP', 12247, 8165],
    ['268 MP', 16384, 16384],
  ])('is two bytes a pixel of it, told, and let go: %s', (_, width, height) => {
    const { device, tiles, told } = standIn();
    painted(device, width, height);
    const side = Math.min(width, height);
    expect(tiles).toEqual([{ bytes: side * side, gone: true }]);
    expect(told()).toBe(side * side * 2);
    expect(workingBytes()).toBe(0);
    // An eighth of the picture it is painted on, at the most.
    expect(told()).toBeLessThanOrEqual((width * height * 16) / 8);
  });

  it('is let go whatever fails', () => {
    const { device, asks } = standIn();
    painted(device, 60, 40);
    expect(asks()).toBeGreaterThan(4);
    for (let nth = 1; nth <= asks(); nth++) {
      const stand = standIn(nth);
      expect(() => painted(stand.device, 60, 40)).toThrow('refused');
      expect(workingBytes(), `ask ${nth}`).toBe(0);
      expect(
        stand.tiles.every(({ gone }) => gone),
        `ask ${nth}`,
      ).toBe(true);
    }
  });
});
