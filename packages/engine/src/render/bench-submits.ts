import { BUFFER } from './gpu/flags';

/*
 * What a run asks of the GPU, watched from its queue on any adapter (a
 * runner's Mac stamps no passes, which `bench-passes.ts` needs): how long
 * each submit holds the GPU, so nothing else drawn on it waits long, and
 * how many bytes are read back off it. It wraps the device's own calls for
 * the time it watches, so nothing in the engine changes for it.
 */

/** A submit: when it was handed over, when the GPU was done with it (ms), and what it was for (its encoders' labels). */
export type Submitted = { asked: number; done: number; of?: string };

/** How long a submit held the GPU, in ms to a tenth, and what it was for. */
export type Hold = { ms: number; of: string };

/**
 * How long each submit held the GPU: from when it was asked or the one
 * before it was done, whichever is later (a GPU left idle while the CPU
 * works is no submit's time), to when it was done. In the order asked.
 */
function holdsOf(submits: readonly Submitted[]): Hold[] {
  let before = Number.NEGATIVE_INFINITY;
  return submits.map(({ asked, done, of = '' }) => {
    const ms = Math.max(0, done - Math.max(asked, before));
    before = Math.max(before, done);
    return { ms: Math.round(ms * 10) / 10, of };
  });
}

/** The longest of `holds`; nothing held when there are none. */
const longestOf = (holds: readonly Hold[]): Hold =>
  holds.reduce((most, hold) => (hold.ms > most.ms ? hold : most), {
    ms: 0,
    of: '',
  });

/** How long the longest submit held the GPU, in ms to a tenth (`holdsOf`). */
export const longestSubmit = (submits: readonly Submitted[]): number =>
  longestOf(holdsOf(submits)).ms;

/**
 * The submit that holds the GPU longest when each is timed once a run and
 * its median taken: among hundreds of submits a machine's own pause falls
 * on another one each run, and is no submit's work. Null when the runs did
 * not submit the same.
 */
export function longestByMedian(runs: readonly Hold[][]): Hold | null {
  const [first] = runs;
  if (!first || runs.some(({ length }) => length !== first.length)) return null;
  return longestOf(
    first.map(({ of }, i) => {
      const each = runs.map((holds) => holds[i].ms).sort((a, b) => a - b);
      return { ms: each[each.length >> 1], of };
    }),
  );
}

export type SubmitsSeen = {
  submits: number;
  /** The longest submit (`longestSubmit`). */
  longest: number;
  /** Bytes of the buffers read back, all of them together. */
  readBytes: number;
};

/** Watches `device` until `stop`, which waits for the GPU to be done. */
export function watchSubmits(device: GPUDevice) {
  const { queue } = device;
  const { submit, onSubmittedWorkDone } = queue;
  const { createBuffer, createCommandEncoder } = device;
  const ends: Promise<Submitted>[] = [];
  let readBytes = 0;
  let holds: Hold[] = [];
  const labels = new WeakMap<GPUCommandBuffer, string>();
  device.createCommandEncoder = (descriptor) => {
    const encoder = createCommandEncoder.call(device, descriptor);
    const { finish } = encoder;
    encoder.finish = (given) => {
      const buffer = finish.call(encoder, given);
      labels.set(buffer, encoder.label);
      return buffer;
    };
    return encoder;
  };
  queue.submit = (buffers) => {
    const of = [...buffers].map((each) => labels.get(each)).join(', ');
    const asked = performance.now();
    submit.call(queue, buffers);
    ends.push(
      onSubmittedWorkDone
        .call(queue)
        .then(() => ({ asked, done: performance.now(), of })),
    );
  };
  device.createBuffer = (descriptor) => {
    const buffer = createBuffer.call(device, descriptor);
    if (descriptor.usage & BUFFER.MAP_READ) {
      const map = buffer.mapAsync;
      buffer.mapAsync = (mode, offset = 0, size = descriptor.size - offset) => {
        readBytes += size;
        return map.call(buffer, mode, offset, size);
      };
    }
    return buffer;
  };
  return {
    async stop(): Promise<SubmitsSeen> {
      queue.submit = submit;
      device.createBuffer = createBuffer;
      device.createCommandEncoder = createCommandEncoder;
      holds = holdsOf(await Promise.all(ends));
      return {
        submits: holds.length,
        longest: longestOf(holds).ms,
        readBytes,
      };
    },
    /** How long each submit held the GPU, once stopped. */
    holds: () => holds,
  };
}
