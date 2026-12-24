import { afterEach, describe, expect, it } from 'vitest';
import { emptyPool, type Picture } from '../../src/render/gpu/picture';
import { histogramRank, sweepPlan } from '../../src/render/gpu/rank-histogram';
import { workingBytes } from '../../src/render/memory-budget';

/*
 * What the rank filter's histograms hold (`gpu/rank-histogram.ts`), on a
 * stand-in device that keeps the size of everything made and still there:
 * under 384 MB whatever the picture's size, every buffer and binding
 * within what the device gives, counted in the memory budget while it runs
 * and let go when it is done or fails, and every row of the picture
 * written. What it works out is held on a real device (gpu-rank.spec.ts).
 */

const MiB = 2 ** 20;
/** What WebGPU gives where the engine asks for no more. */
const LEAST = {
  maxBufferSize: 256 * MiB,
  maxStorageBufferBindingSize: 128 * MiB,
};
const MAC = {
  maxBufferSize: 2 ** 31,
  maxStorageBufferBindingSize: 2 ** 31 - 4,
};
type Limits = typeof LEAST;

const STORAGE = 0x80;
const NONE = 0x7fffffff;

type Fake = { size: number; usage: number; destroyed: boolean };
type Copied = { y: number; rows: number; bytes: number; buffer: Fake };

/** A device that answers each read of where rows go on from with `found` (nowhere unless given). */
function standIn(limits: Limits, found: number[][] = []) {
  const live = new Set<Fake>();
  const seen = {
    most: 0,
    budget: 0,
    storage: [] as number[],
    buffers: [] as number[],
    into: [] as Copied[],
    from: [] as Copied[],
    groups: 0,
    submits: 0,
  };
  const reads = [...found];
  const buffer = ({ size, usage }: { size: number; usage: number }) => {
    const made: Fake = { size, usage, destroyed: false };
    live.add(made);
    seen.buffers.push(size);
    seen.most = Math.max(
      seen.most,
      [...live].reduce((sum, each) => sum + each.size, 0),
    );
    seen.budget = Math.max(seen.budget, workingBytes());
    return Object.assign(made, {
      destroy() {
        made.destroyed = true;
        live.delete(made);
      },
      mapAsync: async () => {},
      unmap() {},
      getMappedRange: (_: number, bytes: number) => {
        const answer = new Int32Array(bytes / 4).fill(NONE);
        const given = reads.shift();
        if (given) answer.set(given);
        return answer.buffer;
      },
    });
  };
  const copied = (
    place: { origin: number[] },
    layout: { buffer: Fake; bytesPerRow: number },
    size: number[],
  ) => ({
    y: place.origin[1],
    rows: size[1],
    bytes: layout.bytesPerRow * size[1],
    buffer: layout.buffer,
  });
  const device = {
    limits: {
      ...limits,
      maxTextureDimension2D: 16384,
    },
    queue: {
      writeBuffer: (to: Fake, _: number, data: ArrayBufferView) => {
        expect(data.byteLength).toBeLessThanOrEqual(to.size);
      },
      submit: () => {
        seen.submits++;
      },
    },
    createBuffer: buffer,
    createTexture: ({ size: [width, height] }: { size: number[] }) => ({
      width,
      height,
      createView: () => ({}),
      destroy() {},
    }),
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: ({
      entries,
    }: {
      entries: { resource: { buffer?: Fake } }[];
    }) => {
      for (const { resource } of entries) {
        if (resource.buffer && resource.buffer.usage & STORAGE) {
          seen.storage.push(resource.buffer.size);
        }
      }
      return {};
    },
    createCommandEncoder: () => ({
      clearBuffer: (of: Fake, at: number, bytes: number) => {
        expect(at + bytes).toBeLessThanOrEqual(of.size);
      },
      copyTextureToBuffer: (...given: Parameters<typeof copied>) => {
        seen.from.push(copied(...given));
      },
      copyBufferToTexture: (
        layout: Parameters<typeof copied>[1],
        place: Parameters<typeof copied>[0],
        size: number[],
      ) => {
        seen.into.push(copied(place, layout, size));
      },
      copyBufferToBuffer: () => {},
      beginComputePass: () => ({
        setPipeline() {},
        setBindGroup() {},
        dispatchWorkgroups: (groups: number) => {
          seen.groups = Math.max(seen.groups, groups);
        },
        end() {},
      }),
      finish: () => ({}),
    }),
  };
  return { device: device as unknown as GPUDevice, seen, live };
}

const pictureOn = (device: GPUDevice, width: number, height: number) =>
  ({
    texture: device.createTexture({ size: [width, height] } as never),
    width,
    height,
  }) satisfies Picture;

const SIZES = [
  ['a pixel', 1, 1],
  ['a preview', 2048, 1365],
  ['24 MP', 6000, 4000],
  ['100 MP', 12000, 8334],
  ['268 MP', 16384, 16384],
] as const;

afterEach(() => emptyPool());

describe('the rank filter’s memory', () => {
  for (const [given, limits] of [
    ['what WebGPU gives at the least', LEAST],
    ['a Mac', MAC],
  ] as const) {
    for (const [name, width, height] of SIZES) {
      it(`${name} on ${given}: under 384 MB, each buffer within the limits, every row written`, async () => {
        for (const r of [3, 12, 40]) {
          const { device, seen, live } = standIn(limits);
          const input = pictureOn(device, width, height);
          let jobs = 0;
          await histogramRank(device, input, r, 5, undefined, (each) => {
            jobs += each;
          });
          expect(seen.most).toBeLessThan(384e6);
          for (const size of seen.buffers) {
            expect(size).toBeLessThanOrEqual(limits.maxBufferSize);
          }
          for (const size of seen.storage) {
            expect(size).toBeLessThanOrEqual(
              limits.maxStorageBufferBindingSize,
            );
          }
          // Told to the budget: what is held, and all of it given back.
          expect(seen.budget).toBeGreaterThanOrEqual(seen.most - 64);
          expect(workingBytes()).toBe(0);
          expect(live.size).toBe(0);
          expect(seen.groups).toBeLessThanOrEqual(65535);
          // Each band taken from the picture and put into the result once.
          expect(seen.from.map(({ y, rows }) => [y, rows])).toEqual(
            seen.into.map(({ y, rows }) => [y, rows]),
          );
          let next = 0;
          for (const { y, rows, bytes, buffer } of seen.into) {
            expect(y).toBe(next);
            expect(bytes).toBeLessThanOrEqual(buffer.size);
            next += rows;
          }
          expect(next).toBe(height);
          const { parts, span } = sweepPlan(limits, width, height, r);
          expect(parts * span).toBeGreaterThanOrEqual(width);
          expect(jobs).toBe(
            Math.ceil(height / 7) * Math.ceil(width / span) * 3,
          );
        }
      });
    }
  }

  it('gives back what it held when it fails', async () => {
    const { device, live } = standIn(MAC);
    const input = pictureOn(device, 600, 400);
    const failing = {
      ...device,
      queue: {
        ...device.queue,
        submit: () => {
          throw new Error('The GPU was lost.');
        },
      },
    } as unknown as GPUDevice;
    await expect(histogramRank(failing, input, 5, 60)).rejects.toThrow('lost');
    expect(workingBytes()).toBe(0);
    expect(live.size).toBe(0);
  });

  it('goes over again only the bands with an answer outside, from the result so far', async () => {
    // The first job of the first go goes on up, the last one down.
    const { parts, bands, jobs } = sweepPlan(MAC, 6000, 4000, 12);
    const none = [NONE, NONE];
    const first = [
      [9000, NONE],
      ...Array.from({ length: jobs - 2 }, () => none),
      [NONE, -90000],
    ].flat();
    const { device, seen } = standIn(MAC, [first]);
    const input = pictureOn(device, 6000, 4000);
    const goes: number[] = [];
    await histogramRank(device, input, 12, 312, undefined, (each) =>
      goes.push(each),
    );
    expect(parts).toBeGreaterThan(0);
    expect(goes).toEqual([jobs, 2]);
    const again = seen.into.slice(bands.length).map(({ y }) => y);
    expect(again).toEqual([0, bands[bands.length - 1].y]);
  });
});
