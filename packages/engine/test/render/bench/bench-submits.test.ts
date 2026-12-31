import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  longestByMedian,
  longestSubmit,
  watchSubmits,
} from '../../../src/render/bench/bench-submits';
import { BUFFER } from '../../../src/render/gpu/flags';

describe('how long a submit holds the GPU', () => {
  it('is from when it was asked, or the one before was done, to its end', () => {
    expect(longestSubmit([])).toBe(0);
    // Asked at once, done one after another: 30, 20 and 45 ms.
    expect(
      longestSubmit([
        { asked: 0, done: 30 },
        { asked: 1, done: 50 },
        { asked: 2, done: 95 },
      ]),
    ).toBe(45);
    // The GPU idle for a second while the CPU works: no submit's time.
    expect(
      longestSubmit([
        { asked: 0, done: 10 },
        { asked: 1010, done: 1035 },
      ]),
    ).toBe(25);
  });

  it('is told by the median of each over the runs, so a pause is none’s', () => {
    const run = (...ms: number[]) =>
      ms.map((each, i) => ({ ms: each, of: `submit ${i}` }));
    expect(
      longestByMedian([run(9, 40, 300), run(200, 42, 3), run(8, 41, 4)]),
    ).toEqual({ ms: 41, of: 'submit 1' });
    expect(longestByMedian([run(9, 40), run(9)])).toBeNull();
    expect(longestByMedian([])).toBeNull();
  });
});

describe('a device watched', () => {
  const stand = () => {
    const createCommandEncoder = ({ label = '' } = {}) => ({
      label,
      finish: () => ({}),
    });
    const done: (() => void)[] = [];
    const queue = {
      submit: () => {},
      onSubmittedWorkDone: () =>
        new Promise<void>((resolve) => done.push(resolve)),
    };
    const device = {
      queue,
      createCommandEncoder,
      createBuffer: ({ size }: { size: number }) => ({
        size,
        mapAsync: async () => {},
      }),
    } as unknown as GPUDevice;
    return { device, done };
  };

  it('tells its submits and the bytes read back, and is left as it was', async () => {
    const { device, done } = stand();
    const { submit } = device.queue;
    const { createBuffer, createCommandEncoder } = device;
    const watch = watchSubmits(device);
    device.queue.submit([]);
    device.queue.submit([]);
    const read = device.createBuffer({ size: 64, usage: BUFFER.MAP_READ });
    await read.mapAsync(1);
    await read.mapAsync(1, 16);
    // A buffer that isn't read back counts for nothing.
    await device
      .createBuffer({ size: 4096, usage: BUFFER.STORAGE })
      .mapAsync(2);
    for (const each of done) each();
    expect(await watch.stop()).toMatchObject({
      submits: 2,
      readBytes: 64 + 48,
      reads: 2,
      largestRead: 64,
    });
    expect(device.queue.submit).toBe(submit);
    expect(device.createBuffer).toBe(createBuffer);
    expect(device.createCommandEncoder).toBe(createCommandEncoder);
  });

  it('says what each submit was for', async () => {
    const { device, done } = stand();
    const watch = watchSubmits(device);
    for (const label of ['short', 'long']) {
      const encoder = device.createCommandEncoder({ label });
      device.queue.submit([encoder.finish()]);
    }
    done[0]();
    await new Promise((later) => setTimeout(later, 5));
    done[1]();
    const { longest } = await watch.stop();
    const [short, long] = watch.holds();
    expect(short.of).toBe('short');
    expect(long).toEqual({ ms: longest, of: 'long' });
  });

  describe('with its submits apart', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('hands each over once the one before is done, and lets nothing go before its turn', async () => {
      const said: string[] = [];
      class GPUBuffer {
        destroy() {
          said.push('destroyed');
        }
        async mapAsync() {
          said.push('mapped');
        }
      }
      class GPUTexture {
        destroy() {}
      }
      vi.stubGlobal('GPUBuffer', GPUBuffer);
      vi.stubGlobal('GPUTexture', GPUTexture);
      const done: (() => void)[] = [];
      const numbers = new Uint32Array([1]);
      const device = {
        createBuffer: () => new GPUBuffer(),
        createCommandEncoder: ({ label = '' } = {}) => ({
          label,
          finish: () => ({ label }),
        }),
        queue: {
          submit: ([{ label }]: { label: string }[]) => {
            said.push(label);
          },
          writeBuffer: (_: unknown, __: number, [value]: Uint32Array) => {
            said.push(`wrote ${value}`);
          },
          writeTexture: () => {},
          copyExternalImageToTexture: () => {
            said.push('canvas');
          },
          onSubmittedWorkDone: () =>
            new Promise<void>((resolve) => done.push(resolve)),
        },
      } as unknown as GPUDevice;
      const {
        submit,
        writeBuffer,
        copyExternalImageToTexture,
        onSubmittedWorkDone,
      } = device.queue;
      const { destroy } = GPUBuffer.prototype;

      const watch = watchSubmits(device, true);
      const buffer = device.createBuffer({ size: 4, usage: BUFFER.STORAGE });
      const ask = (label: string) =>
        device.queue.submit([device.createCommandEncoder({ label }).finish()]);
      ask('first');
      device.queue.writeBuffer(buffer, 0, numbers);
      numbers[0] = 2;
      ask('second');
      buffer.destroy();
      const settled = (ms = 0) => new Promise((later) => setTimeout(later, ms));
      await settled();
      expect(said).toEqual(['first']);
      done[0]();
      await settled();
      expect(said).toEqual(['first', 'wrote 1', 'second']);
      // A canvas is copied at once, and done before the next is timed.
      device.queue.copyExternalImageToTexture(
        {} as GPUCopyExternalImageSourceInfo,
        {} as GPUCopyExternalImageDestInfo,
        [1, 1],
      );
      ask('third');
      done[1]();
      await settled();
      expect(said.slice(3)).toEqual(['canvas', 'destroyed']);
      await settled(30);
      done[2]();
      await settled();
      expect(said.at(-1)).toBe('third');
      done[3]();
      expect(await watch.stop()).toMatchObject({ submits: 3 });
      const holds = watch.holds();
      expect(holds.map(({ of }) => of)).toEqual(['first', 'second', 'third']);
      expect(holds[2].ms).toBeLessThan(25);
      expect(device.queue).toMatchObject({
        submit,
        writeBuffer,
        copyExternalImageToTexture,
        onSubmittedWorkDone,
      });
      expect(GPUBuffer.prototype.destroy).toBe(destroy);
    });
  });
});
