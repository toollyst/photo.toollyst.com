import { describe, expect, it } from 'vitest';
import {
  longestByMedian,
  longestSubmit,
  watchSubmits,
} from '../../src/render/bench-submits';
import { BUFFER } from '../../src/render/gpu/flags';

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
});
