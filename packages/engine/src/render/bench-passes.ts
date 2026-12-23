import { BUFFER, MAP_READ } from './gpu/flags';

/*
 * The G5 bench's look inside one run (E-04): how long the GPU takes over
 * each pass, by its label and the workgroups it runs (a fill's levels are
 * told apart by them), and where the CPU goes between what it asks of the
 * device. It wraps the device's own calls for the time it watches, so
 * nothing in the engine changes for it. The device has to be opened with
 * `timestamp-query` (`gpu/device.ts`'s `openWith`).
 */

/** `GPUBufferUsage.QUERY_RESOLVE`. */
const QUERY_RESOLVE = 0x200;

export type PassTime = {
  /** The pass's label, and its workgroups across and down. */
  pass: string;
  count: number;
  /** GPU milliseconds, all of them together. */
  ms: number;
};

export type Gap = {
  /** What was asked of the device before the CPU went on alone, and after. */
  from: string;
  to: string;
  /** Milliseconds since the watch began, and how long the gap was. */
  at: number;
  ms: number;
};

/** The most passes timed: a query set holds 4096 stamps. */
const MOST = 2048;
/** Gaps told, in ms, at least. */
const LEAST_GAP = 2;

/** Watches `device` until `stop`, which gives the passes (the longest first) and the CPU's gaps in order. */
export function watchPasses(device: GPUDevice) {
  const query = device.createQuerySet({ type: 'timestamp', count: MOST * 2 });
  const labels: string[] = [];
  let untimed = 0;
  const events: { what: string; at: number }[] = [];
  const began = performance.now();
  const tell = (what: string) =>
    events.push({ what, at: performance.now() - began });
  tell('start');

  const { createCommandEncoder } = device;
  const { submit, writeTexture, onSubmittedWorkDone } = device.queue;
  const { createBuffer } = device;
  device.createCommandEncoder = (descriptor) => {
    tell(`encode ${descriptor?.label ?? ''}`);
    const encoder = createCommandEncoder.call(device, descriptor);
    const begin = encoder.beginComputePass;
    encoder.beginComputePass = (given) => {
      const k = labels.length;
      if (k >= MOST) {
        untimed++;
        return begin.call(encoder, given);
      }
      const label = given?.label || descriptor?.label || 'pass';
      labels.push(label);
      const pass = begin.call(encoder, {
        ...given,
        timestampWrites: {
          querySet: query,
          beginningOfPassWriteIndex: k * 2,
          endOfPassWriteIndex: k * 2 + 1,
        },
      });
      const dispatch = pass.dispatchWorkgroups;
      pass.dispatchWorkgroups = (x, y, z) => {
        labels[k] = `${label} ${x}×${y ?? 1}`;
        return dispatch.call(pass, x, y, z);
      };
      return pass;
    };
    return encoder;
  };
  device.queue.submit = (buffers) => {
    submit.call(device.queue, buffers);
    tell('submit');
  };
  device.queue.writeTexture = (to, data, layout, size) => {
    tell(`write ${to.texture.label || to.texture.format}`);
    writeTexture.call(device.queue, to, data, layout, size as number[]);
    tell('written');
  };
  device.createBuffer = (descriptor) => {
    const buffer = createBuffer.call(device, descriptor);
    const map = buffer.mapAsync;
    buffer.mapAsync = async (...args) => {
      tell(`map ${descriptor.size} bytes`);
      await map.apply(buffer, args);
      tell(`mapped ${descriptor.size} bytes`);
      return undefined;
    };
    return buffer;
  };

  return {
    async stop() {
      await onSubmittedWorkDone.call(device.queue);
      tell('done');
      Object.assign(device, {
        createCommandEncoder,
        createBuffer,
      });
      Object.assign(device.queue, { submit, writeTexture });
      const times = await stampsOf(device, query, labels.length);
      query.destroy();
      return {
        passes: passTimes(labels, times),
        gaps: gapsOf(events),
        untimed,
        ms: events[events.length - 1].at,
      };
    },
  };
}

/** The query set's first `count` pairs, read back: nanoseconds. */
async function stampsOf(device: GPUDevice, query: GPUQuerySet, count: number) {
  if (!count) return new BigUint64Array();
  const bytes = count * 16;
  const resolved = device.createBuffer({
    size: bytes,
    usage: QUERY_RESOLVE | BUFFER.COPY_SRC,
  });
  const read = device.createBuffer({
    size: bytes,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const encoder = device.createCommandEncoder();
  encoder.resolveQuerySet(query, 0, count * 2, resolved, 0);
  encoder.copyBufferToBuffer(resolved, 0, read, 0, bytes);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const times = new BigUint64Array(read.getMappedRange().slice(0));
  resolved.destroy();
  read.destroy();
  return times;
}

const tenth = (ms: number) => Math.round(ms * 10) / 10;

/** Passes of one name summed, from their pairs of stamps in nanoseconds; the longest first. */
export function passTimes(
  labels: readonly string[],
  stamps: BigUint64Array,
): PassTime[] {
  const sums = new Map<string, PassTime>();
  labels.forEach((pass, k) => {
    const [from, to] = [stamps[k * 2], stamps[k * 2 + 1]];
    const ms = to > from ? Number(to - from) / 1e6 : 0;
    const sum = sums.get(pass) ?? { pass, count: 0, ms: 0 };
    sum.count++;
    sum.ms += ms;
    sums.set(pass, sum);
  });
  return [...sums.values()]
    .map((sum) => ({ ...sum, ms: tenth(sum.ms) }))
    .sort((a, b) => b.ms - a.ms);
}

/** The times between two things asked of the device, `LEAST_GAP` ms or more, in order. */
export function gapsOf(events: readonly { what: string; at: number }[]): Gap[] {
  return events.slice(1).flatMap((event, i) => {
    const before = events[i];
    const ms = event.at - before.at;
    return ms < LEAST_GAP
      ? []
      : [
          {
            from: before.what,
            to: event.what,
            at: tenth(before.at),
            ms: tenth(ms),
          },
        ];
  });
}
