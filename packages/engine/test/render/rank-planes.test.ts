import { afterEach, describe, expect, it } from 'vitest';
import { inBlocks, planesRank } from '../../src/render/gpu/math/rank-planes';
import { NEAR_CELL, TILE } from '../../src/render/gpu/math/rank-wgsl';
import { emptyPool, type Picture } from '../../src/render/gpu/picture';
import { workingBytes } from '../../src/render/memory-budget';

/*
 * What the rank filter holds (`gpu/math/rank-planes.ts`), on a stand-in device
 * that keeps the size of everything made and still there: under 384 MB
 * whatever the picture's size, every buffer and binding within what the
 * device gives, counted in the memory budget while it runs and let go when
 * it is done or fails, and every cell of the picture gone over in a band
 * that reaches it. What it works out is held on a real device
 * (gpu-rank.spec.ts).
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

type Fake = {
  size: number;
  usage: number;
  destroyed: boolean;
  data?: Uint32Array;
};
/** One run of a shader: the numbers it was given, the cells it took and the workgroups. */
type Run = {
  top: number;
  rows: number;
  cells: Uint32Array;
  planes: number;
};

/** A device whose first go finds these cells to be gone over again, and this range of steps. */
function standIn(
  limits: Limits,
  {
    again = [],
    most = 0,
    least = 0,
  }: { again?: number[]; most?: number; least?: number } = {},
) {
  const live = new Set<Fake>();
  const seen = {
    most: 0,
    budget: 0,
    storage: [] as number[],
    buffers: [] as number[],
    groups: 0,
    runs: [] as Run[],
  };
  let uniform = new Int32Array(12);
  let list = new Uint32Array();
  let bandRows = 0;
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
      getMappedRange: () => {
        const answer = new Uint32Array(size / 4);
        answer[0] = most;
        answer[1] = least;
        for (const cell of again) answer[2 + (cell >> 5)] |= 1 << (cell & 31);
        return answer.buffer;
      },
    });
  };
  const device = {
    limits: { ...limits, maxTextureDimension2D: 16384 },
    queue: {
      writeBuffer: (to: Fake, _: number, data: Int32Array | Uint32Array) => {
        expect(data.byteLength).toBeLessThanOrEqual(to.size);
        if (data instanceof Int32Array) uniform = data.slice() as never;
        else list = data.slice() as never;
      },
      submit: () => {},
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
          expect(resource.buffer.destroyed).toBe(false);
          seen.storage.push(resource.buffer.size);
        }
      }
      return {};
    },
    createCommandEncoder: () => ({
      copyBufferToBuffer: () => {},
      beginComputePass: () => {
        let told = false;
        return {
          setPipeline() {},
          setBindGroup() {},
          dispatchWorkgroups: (x: number, y = 1) => {
            seen.groups = Math.max(seen.groups, x, y);
            const [, , top, , planes, , , , first, count] = uniform;
            // The planes of a band, then the cells in it: each run's once.
            if (!count) bandRows = y;
            else if (!told) {
              told = true;
              const cells = list.subarray(first, first + count);
              seen.runs.push({ top, rows: bandRows, cells, planes });
            }
          },
          end() {},
        };
      },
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

/** Every one of the cells once, in whatever order, and each in a band whose planes reach it and a window round it. */
function holdRuns(runs: Run[], cells: Uint32Array, tall: number, r: number) {
  const all = new Uint32Array(
    runs.reduce((sum, run) => sum + run.cells.length, 0),
  );
  let at = 0;
  for (const run of runs) {
    all.set(run.cells, at);
    at += run.cells.length;
    const ys = run.cells.map((cell) => (cell >>> 16) * tall);
    const least = ys.reduce((a, b) => Math.min(a, b));
    const most = ys.reduce((a, b) => Math.max(a, b));
    expect(least).toBeGreaterThanOrEqual(run.top);
    expect(most + tall + 2 * r).toBeLessThanOrEqual(run.top + run.rows);
  }
  expect(all.length).toBe(cells.length);
  all.sort();
  expect(cells.findIndex((cell, i) => cell !== all[i])).toBe(-1);
}
function cellsOf(
  width: number,
  height: number,
  [wide, tall]: readonly number[],
) {
  const across = Math.ceil(width / wide);
  return new Uint32Array(across * Math.ceil(height / tall)).map(
    (_, i) => (i % across) | (Math.floor(i / across) << 16),
  );
}

describe('the rank filter’s memory', () => {
  for (const [given, limits] of [
    ['what WebGPU gives at the least', LEAST],
    ['a Mac', MAC],
  ] as const) {
    for (const [name, width, height] of SIZES) {
      it(`${name} on ${given}: under 384 MB, each buffer within the limits, every cell gone over`, async () => {
        for (const r of [3, 15, 16, 40]) {
          const cell = r > 15 ? [TILE, TILE] : NEAR_CELL;
          const cells = cellsOf(width, height, cell);
          // Once with ordinary light, once with a sun in it: every cell again, with the most bits.
          for (const bright of [false, true]) {
            const { device, seen, live } = standIn(
              limits,
              bright
                ? {
                    again: [0, cells.length - 1],
                    most: 2e9,
                    least: 2e9,
                  }
                : {},
            );
            const input = pictureOn(device, width, height);
            const goes: number[] = [];
            await planesRank(device, input, r, 5, {}, (each) => {
              goes.push(each);
            });
            expect(seen.most).toBeLessThan(384e6);
            expect(Math.max(...seen.buffers)).toBeLessThanOrEqual(
              limits.maxBufferSize,
            );
            expect(Math.max(...seen.storage)).toBeLessThanOrEqual(
              limits.maxStorageBufferBindingSize,
            );
            // Told to the budget: what is held, and all of it given back.
            expect(seen.budget).toBeGreaterThanOrEqual(seen.most - 48);
            expect(workingBytes()).toBe(0);
            expect(live.size).toBe(0);
            expect(seen.groups).toBeLessThanOrEqual(65535);
            const first = seen.runs.filter(({ planes }) => planes === 13);
            const second = seen.runs.filter(({ planes }) => planes === 32);
            holdRuns(first, cells, cell[1], r);
            const ran = first.flatMap((run) => [
              ...run.cells.slice(0, 1),
              ...run.cells.slice(-1),
            ]);
            const again = new Set([ran[0], ran[ran.length - 1]]);
            holdRuns(
              second,
              Uint32Array.from(bright ? again : []).sort(),
              cell[1],
              r,
            );
            expect(goes).toEqual([
              cells.length,
              ...(bright ? [again.size] : []),
            ]);
          }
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
    await expect(planesRank(failing, input, 5, 60)).rejects.toThrow('lost');
    expect(workingBytes()).toBe(0);
    expect(live.size).toBe(0);
  });

  it('takes as many bits again as the picture’s own range', async () => {
    const { device, seen } = standIn(MAC, {
      again: [3],
      // 60 times white, and a little below black.
      most: 244_800,
      least: 100,
    });
    await planesRank(device, pictureOn(device, 600, 400), 12, 312);
    expect(new Set(seen.runs.map(({ planes }) => planes))).toEqual(
      new Set([13, 18]),
    );
  });

  it('goes down a block of cells before the next, a band at a time', () => {
    // 20 cells of 8 px across (blocks of 16) and 6 down, in bands of 4.
    const cells = cellsOf(160, 48, [8, 8]);
    const { list, starts } = inBlocks(cells, 4, 2, 8);
    expect(starts).toEqual([0, 80, 120]);
    const xy = Array.from(list, (cell) => [cell & 0xffff, cell >>> 16]);
    expect(xy.slice(0, 17)).toEqual([
      ...Array.from({ length: 16 }, (_, x) => [x, 0]),
      [0, 1],
    ]);
    expect(xy[64]).toEqual([16, 0]);
    expect(xy[80]).toEqual([0, 4]);
    expect([...list].sort((a, b) => a - b)).toEqual([...cells]);
  });

  it('says how far it looks at the most', async () => {
    const { device } = standIn(MAC);
    await expect(
      planesRank(device, pictureOn(device, 60, 40), 41, 5),
    ).rejects.toThrow('40 px');
  });
});
