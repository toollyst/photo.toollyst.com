import { describe, expect, it } from 'vitest';
import {
  gapsOf,
  passTimes,
  watchPasses,
} from '../../../src/render/bench/bench-passes';
import {
  answerKey,
  forgetModelAnswers,
  viewOf,
} from '../../../src/render/models/model-answers';

/*
 * The G5 bench's look inside a run (`bench-passes.ts`): the GPU's stamps
 * summed by kernel, each in a pass of its own while it is watched, the
 * CPU's time between what it asks; and what a model said forgotten between
 * timed runs, so it looks at each picture anew.
 */

type Kernel = {
  pipeline: string;
  /** What is bound, by its group. */
  groups: Record<number, unknown[]>;
  size: number[];
};
type Set = { stamps: BigUint64Array; destroyed: boolean };
type Pass = { label?: string; timestampWrites?: GPUComputePassTimestampWrites };

/** The most stamps a query set holds, as WebGPU has it. */
const STAMPS = 4096;

/** A device that runs nothing: it keeps what each pass was asked to run, and a kernel takes it as many ms as it has workgroups across. */
function standIn() {
  const passes: Kernel[][] = [];
  const sets: Set[] = [];
  let clock = 5_000_000n;
  const device = {
    queue: {
      submit() {},
      writeTexture() {},
      onSubmittedWorkDone: async () => undefined,
    },
    createQuerySet({ count }: { count: number }) {
      if (count > STAMPS) throw new Error('too many stamps for a set');
      const set = {
        stamps: new BigUint64Array(count),
        destroyed: false,
        destroy() {
          set.destroyed = true;
        },
      };
      sets.push(set);
      return set;
    },
    createBuffer: ({ size }: { size: number }) => {
      const bytes = new ArrayBuffer(size);
      return {
        bytes,
        mapAsync: async () => undefined,
        getMappedRange: () => bytes,
        destroy() {},
      };
    },
    createCommandEncoder() {
      let open = false;
      return {
        beginComputePass(given: Pass = {}) {
          if (open) throw new Error('a compute pass is open');
          open = true;
          const ran: Kernel[] = [];
          passes.push(ran);
          const on = given.timestampWrites;
          const stamp = (at: GPUSize32 | undefined) => {
            if (on && at !== undefined)
              (on.querySet as unknown as Set).stamps[at] = clock;
          };
          stamp(on?.beginningOfPassWriteIndex);
          let pipeline = '';
          const groups: Kernel['groups'] = {};
          const run = (size: number[]) => {
            if (!open) throw new Error('the pass has ended');
            if (!pipeline) throw new Error('no pipeline is set');
            clock += BigInt(size[0]) * 1_000_000n;
            ran.push({ pipeline, groups: { ...groups }, size });
          };
          return {
            setPipeline(given: { label: string }) {
              pipeline = given.label || 'unnamed';
            },
            setBindGroup(at: number, ...bound: unknown[]) {
              groups[at] = bound;
            },
            dispatchWorkgroups: (...size: number[]) => run(size),
            dispatchWorkgroupsIndirect: () => run([1]),
            end() {
              if (!open) throw new Error('the pass has ended');
              open = false;
              stamp(on?.endOfPassWriteIndex);
            },
          };
        },
        resolveQuerySet(
          set: Set,
          first: number,
          count: number,
          { bytes }: { bytes: ArrayBuffer },
          offset: number,
        ) {
          if (offset % 256) throw new Error('resolved at no multiple of 256');
          new BigUint64Array(bytes, offset, count).set(
            set.stamps.subarray(first, first + count),
          );
        },
        copyBufferToBuffer(
          from: { bytes: ArrayBuffer },
          _: number,
          to: { bytes: ArrayBuffer },
        ) {
          new Uint8Array(to.bytes).set(new Uint8Array(from.bytes));
        },
        finish: () => ({}),
      };
    },
  };
  return { device: device as unknown as GPUDevice, passes, sets };
}

const pipeline = (label: string) => ({ label }) as GPUComputePipeline;
const group = (of: string) => ({ of }) as unknown as GPUBindGroup;

/** Four kernels in one pass, each told only what is new to it. */
function fourInOne(device: GPUDevice) {
  const encoder = device.createCommandEncoder({ label: 'fill' });
  const pass = encoder.beginComputePass({ label: 'all of it' });
  pass.setPipeline(pipeline('search'));
  pass.setBindGroup(0, group('a level'));
  pass.setBindGroup(1, group('a place'), [256]);
  pass.dispatchWorkgroups(2, 3);
  pass.setBindGroup(1, group('a place'), [512]);
  pass.dispatchWorkgroups(4);
  pass.setPipeline(pipeline('vote'));
  pass.dispatchWorkgroups(2, 3);
  pass.setPipeline(pipeline(''));
  pass.dispatchWorkgroupsIndirect({} as GPUBuffer, 0);
  pass.end();
  device.queue.submit([encoder.finish()]);
}

/** What each of the four is run with. */
const FOUR: Kernel[] = [
  ['search', 256, [2, 3]],
  ['search', 512, [4]],
  ['vote', 512, [2, 3]],
  ['unnamed', 512, [1]],
].map(([pipeline, offset, size]) => ({
  pipeline: pipeline as string,
  groups: { 0: [{ of: 'a level' }], 1: [{ of: 'a place' }, [offset]] },
  size: size as number[],
}));

describe('a pass of many kernels', () => {
  it('is timed kernel by kernel, each bound as it was', async () => {
    const { device, passes } = standIn();
    fourInOne(device);
    expect(passes).toEqual([FOUR]);

    const watch = watchPasses(device);
    fourInOne(device);
    const seen = await watch.stop();
    expect(passes.slice(1)).toEqual(FOUR.map((kernel) => [kernel]));
    expect(seen.passes).toEqual([
      { pass: 'search 4×1', count: 1, ms: 4 },
      { pass: 'search 2×3', count: 1, ms: 2 },
      { pass: 'vote 2×3', count: 1, ms: 2 },
      // A pipeline with no name of its own goes by its pass's.
      { pass: 'all of it', count: 1, ms: 1 },
    ]);
  });

  it('is one pass again, by the device’s own calls, once stopped', async () => {
    const { device, passes, sets } = standIn();
    const { createCommandEncoder, createBuffer } = device;
    const { submit, writeTexture } = device.queue;
    const watch = watchPasses(device);
    await watch.stop();
    expect(device.createCommandEncoder).toBe(createCommandEncoder);
    expect(device.createBuffer).toBe(createBuffer);
    expect(device.queue.submit).toBe(submit);
    expect(device.queue.writeTexture).toBe(writeTexture);
    expect(sets.every(({ destroyed }) => destroyed)).toBe(true);
    fourInOne(device);
    expect(passes).toEqual([FOUR]);
  });

  it('has every kernel timed, however many', async () => {
    const { device, passes, sets } = standIn();
    const watch = watchPasses(device);
    const encoder = device.createCommandEncoder();
    // Many strokes' worth in one pass, then a pass each: 8,082 kernels.
    const many = encoder.beginComputePass();
    many.setPipeline(pipeline('relax'));
    for (let k = 0; k < 6000; k++) many.dispatchWorkgroups(1, 1);
    many.end();
    for (let k = 0; k < 2082; k++) {
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline('paint'));
      pass.dispatchWorkgroups(2, 1);
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
    expect((await watch.stop()).passes).toEqual([
      { pass: 'relax 1×1', count: 6000, ms: 6000 },
      { pass: 'paint 2×1', count: 2082, ms: 4164 },
    ]);
    expect(passes).toHaveLength(8082);
    expect(sets.every(({ destroyed }) => destroyed)).toBe(true);
  });
});

describe('a run looked into', () => {
  it('sums each pass’s stamps, the longest first', () => {
    const stamps = new BigUint64Array([
      0n,
      2_000_000n,
      2_000_000n,
      9_000_000n,
      9_000_000n,
      10_500_000n,
      // A pass the adapter gave no stamps of.
      0n,
      0n,
    ]);
    expect(
      passTimes(['search 4×4', 'search 8×8', 'search 4×4', 'vote 1×1'], stamps),
    ).toEqual([
      { pass: 'search 8×8', count: 1, ms: 7 },
      { pass: 'search 4×4', count: 2, ms: 3.5 },
      { pass: 'vote 1×1', count: 1, ms: 0 },
    ]);
  });

  it('tells where the CPU was alone', () => {
    expect(
      gapsOf([
        { what: 'start', at: 0 },
        { what: 'map 16 bytes', at: 1 },
        { what: 'mapped 16 bytes', at: 41 },
        { what: 'submit', at: 41.5 },
      ]),
    ).toEqual([{ from: 'map 16 bytes', to: 'mapped 16 bytes', at: 1, ms: 40 }]);
  });
});

describe('what a model said of a picture', () => {
  it('is kept by the picture its views show, until forgotten', () => {
    const picture = {};
    const view = {};
    viewOf(view, picture);
    const kept = answerKey(view);
    expect(answerKey(picture)).toBe(kept);
    forgetModelAnswers();
    const again = answerKey(view);
    expect(again).not.toBe(kept);
    expect(answerKey(picture)).toBe(again);
    forgetModelAnswers();
    expect(answerKey(picture)).not.toBe(again);
  });
});
