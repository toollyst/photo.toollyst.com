import { afterEach, expect, it, vi } from 'vitest';

import { isClosed, setMemoryBudget, setScratch } from '../../src/render/cache';
import type { Picture } from '../../src/render/gpu/picture';
import { chainsOf } from '../../src/render/pipeline';
import type {
  OutputReport,
  StepJob,
  WorkerMessage,
} from '../../src/render/protocol';
import { run } from '../../src/render/run';
import {
  NO_SETTINGS,
  type Node,
  photos,
  STALE,
  tick,
} from '../../src/render/state';
import {
  openStand,
  standDevice,
  standPicture,
  standSurface,
} from './stand-ins';

/*
 * A run (`run.ts`), its GPU, thumbnails and file stood in for.
 *
 * A run's result, between its pixels and its file (its steps' thumbnails
 * are read back meanwhile), stays open whatever the memory budget says:
 * let go there, the GPU's pool gave its picture to another one, and the
 * file was made of that one's pixels.
 *
 * A step the run before kept as it was replaced is told by the run that
 * takes it up, its error with it: else the window never hears of either.
 */

const gpu = vi.hoisted(() => ({
  device: null as GPUDevice | null,
  /** Lets the thumbnails be read back. */
  thumbs: (() => {}) as () => void,
  encoded: [] as boolean[],
}));
vi.mock('../../src/render/gpu/device', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/device')>()),
  gpuDevice: async () => gpu.device,
}));
vi.mock('../../src/render/gpu/math/fused', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/math/fused')>()),
  fusedPicture: (_: GPUDevice, on: Picture) =>
    standPicture(
      new Float32Array(on.width * on.height * 4),
      on.width,
      on.height,
    ),
}));
vi.mock('../../src/render/gpu/readout', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/readout')>()),
  thumbnailFileOf: () =>
    new Promise<Blob>((done) => {
      gpu.thumbs = () => done(new Blob());
    }),
}));
vi.mock('../../src/render/export/output', async (actual) => ({
  ...(await actual<typeof import('../../src/render/export/output')>()),
  encodeOutput: async (_: unknown, node: Node) => {
    gpu.encoded.push(isClosed(node.surface));
    return { blob: new Blob() };
  },
}));

const { device } = standDevice();
gpu.device = device;

const brighter: StepJob = {
  id: 'a',
  enabled: true,
  layers: [{ id: 'a layer', kind: 'exposure', props: { exposure: 1 } }],
};
const task = () => new Promise((done) => setTimeout(done, 0));

afterEach(() => {
  setMemoryBudget(1e9);
  photos.clear();
  gpu.encoded.length = 0;
});

it('a result waiting on its thumbnails is not let go before its file is made', async () => {
  setScratch(null);
  const floats = () => new Float32Array(40 * 20 * 4);
  const photo = openStand(
    photos,
    'made',
    1,
    standSurface(device, floats(), 40, 20),
  );
  const other = openStand(
    photos,
    'other',
    2,
    standSurface(device, floats(), 40, 20),
  );
  photo.revision = 1;
  const done = run('made', photo, 1, [brighter], 0, () => {}, false);
  await task();
  // Another photo is worked on, and memory is short.
  other.used = tick();
  setMemoryBudget(1);
  await task();
  await task();
  gpu.thumbs();
  await done;
  expect(gpu.encoded).toEqual([false]);
  expect(photo.final && isClosed(photo.final.surface as never)).toBeFalsy();
});

it('a step the replaced run kept as it ended is told by the run that takes it up', async () => {
  const floats = new Float32Array(40 * 20 * 4);
  const photo = openStand(
    photos,
    'made',
    1,
    standSurface(device, floats, 40, 20),
  );
  photo.revision = 1;
  const [chain] = chainsOf([brighter]);
  const report = {
    stepId: brighter.id,
    chain,
    width: 40,
    height: 20,
    thumb: new Blob(),
    passthrough: true,
    failed: [{ stepId: brighter.id, why: 'It could not be drawn.' }],
  };
  // The replaced run: it keeps the step, then ends as stale.
  let end = () => {};
  photo.computing.set(
    chain,
    new Promise<never>((_, reject) => {
      end = () => {
        photo.steps.set(brighter.id, {
          chain,
          surface: standSurface(device, floats, 40, 20),
          settings: NO_SETTINGS,
          report: Promise.resolve(report),
          used: 0,
        });
        photo.computing.delete(chain);
        reject(STALE);
      };
    }),
  );
  const posted: WorkerMessage[] = [];
  const done = run(
    'made',
    photo,
    1,
    [brighter],
    0,
    (message) => posted.push(message),
    false,
  );
  await task();
  end();
  await done;
  expect(posted.filter((each) => each.type === 'step')).toEqual([
    { type: 'step', photoId: 'made', revision: 1, report },
  ]);
  // And with the steps not drawn, before its file.
  const { failed } = report;
  expect(posted.at(-2)).toEqual({
    type: 'undrawn',
    photoId: 'made',
    revision: 1,
    failed,
  });
  expect(posted.at(-1)?.type).toBe('output');
});

it.each([
  ['to be made', false],
  // Gone back to while the other value's file was still being made.
  ['still the last one made', true],
])(
  'a value gone back to reports at once without pixels, then once they are made (its file %s)',
  async (_, kept) => {
    const [width, height] = [3000, 20];
    const photo = openStand(
      photos,
      'made',
      1,
      standSurface(device, new Float32Array(width * height * 4), width, height),
    );
    photo.proxy = standSurface(
      device,
      new Float32Array(2048 * 14 * 4),
      2048,
      14,
    );
    photo.revision = 1;
    const [chain] = chainsOf([brighter]);
    const before = {
      stepId: brighter.id,
      chain,
      width,
      height,
      thumb: new Blob(['before']),
      passthrough: false,
    };
    photo.reports.set(chain, before);
    const file = { blob: new Blob(['file']) } as unknown as OutputReport;
    if (kept) photo.output = { chain, report: file, failed: [] };
    // The step as another value left it, its pixels made at full size.
    photo.steps.set(brighter.id, {
      chain: 'another value',
      surface: standSurface(
        device,
        new Float32Array(width * height * 4),
        width,
        height,
      ),
      settings: NO_SETTINGS,
      report: Promise.resolve({ ...before, chain: 'another value' }),
      used: 0,
    });
    const posted: WorkerMessage[] = [];
    const done = run('made', photo, 1, [brighter], 20, (message) => {
      posted.push(message);
    });
    await task();
    await task();
    const told = () =>
      posted
        .filter((each) => each.type === 'step' || each.type === 'preview')
        .map((each) => [each.type, 'pending' in each.report]);
    expect(told()).toEqual([
      ['step', true],
      ['preview', false],
    ]);
    await new Promise((resolve) => setTimeout(resolve, 40));
    gpu.thumbs();
    await done;
    expect(told()).toEqual([
      ['step', true],
      ['preview', false],
      ['step', false],
    ]);
    expect(before).not.toHaveProperty('pending');
    // Its pixels are there, and a file already made is told as it is.
    expect(photo.steps.get(brighter.id)?.chain).toBe(chain);
    expect(gpu.encoded).toHaveLength(kept ? 0 : 1);
    expect(posted.at(-1)).toMatchObject({
      type: 'output',
      chain,
      ...(kept ? { report: file } : {}),
    });
  },
);

it('a result still there with its file is told at once, never previewed again', async () => {
  const [width, height] = [3000, 20];
  const floats = () => new Float32Array(width * height * 4);
  const photo = openStand(
    photos,
    'made',
    1,
    standSurface(device, floats(), width, height),
  );
  photo.revision = 1;
  const jobs = [brighter, { ...brighter, id: 'b' }];
  const chains = chainsOf(jobs);
  const reports = jobs.map(({ id }, i) => ({
    stepId: id,
    chain: chains[i],
    width,
    height,
    thumb: new Blob(),
    passthrough: false,
  }));
  for (const [i, report] of reports.entries()) {
    photo.reports.set(chains[i], report);
    // Under it, a run replaced before its last step left another value's.
    const at = i ? chains[i] : 'another value';
    photo.steps.set(report.stepId, {
      chain: at,
      surface: standSurface(device, floats(), width, height),
      settings: NO_SETTINGS,
      report: Promise.resolve({ ...report, chain: at }),
      used: 0,
    });
  }
  const file = { blob: new Blob(['file']) } as unknown as OutputReport;
  photo.output = { chain: chains[1], report: file, failed: [] };
  const posted: WorkerMessage[] = [];
  await run('made', photo, 1, jobs, 0, (message) => posted.push(message));
  expect(posted.filter((each) => each.type === 'preview')).toEqual([]);
  expect(
    posted.flatMap((each) => (each.type === 'step' ? [each.report] : [])),
  ).toEqual(reports);
  expect(posted.at(-1)).toMatchObject({ type: 'output', report: file });
});
