import { BUFFER } from './gpu/flags';

/*
 * What a run asks of the GPU, watched from its queue on any adapter (a
 * runner's Mac stamps no passes, which `bench-passes.ts` needs): how long
 * each submit holds the GPU, so nothing else drawn on it waits long, and
 * how many bytes are read back off it. It wraps the device's own calls for
 * the time it watches, so nothing in the engine changes for it.
 */

/** A submit: when it was handed over, when the GPU was done with it (ms), and what it was for (its encoders' labels). */
export type Submitted = { asked: number; done: number; label?: string };

/**
 * How long the longest submit held the GPU, in ms to a tenth: each from
 * when it was asked or the one before it was done, whichever is later (a
 * GPU left idle while the CPU works is no submit's time), to when it was
 * done. In the order asked.
 */
export const longestSubmit = (submits: readonly Submitted[]): number =>
  longestOf(submits).ms;

/** `longestSubmit`, and what it was for. */
function longestOf(submits: readonly Submitted[]) {
  let before = Number.NEGATIVE_INFINITY;
  let longest = 0;
  let of = '';
  for (const { asked, done, label = '' } of submits) {
    const ms = done - Math.max(asked, before);
    if (ms > longest) {
      longest = ms;
      of = label;
    }
    before = Math.max(before, done);
  }
  return { ms: Math.round(longest * 10) / 10, of };
}

export type SubmitsSeen = {
  submits: number;
  /** The longest submit (`longestSubmit`). */
  longest: number;
  /** What it was for: its encoders' labels. */
  of: string;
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
    const label = [...buffers].map((each) => labels.get(each)).join(', ');
    const asked = performance.now();
    submit.call(queue, buffers);
    ends.push(
      onSubmittedWorkDone
        .call(queue)
        .then(() => ({ asked, done: performance.now(), label })),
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
      const submits = await Promise.all(ends);
      const { ms, of } = longestOf(submits);
      return {
        submits: submits.length,
        longest: ms,
        of,
        readBytes,
      };
    },
  };
}
