import { afterEach, expect, it, vi } from 'vitest';

import { isClosed, setMemoryBudget, useScratch } from '../../src/render/cache';
import type { Picture } from '../../src/render/gpu/picture';
import type { StepJob } from '../../src/render/protocol';
import { run } from '../../src/render/run';
import { type Node, photos, tick } from '../../src/render/state';
import {
  openStand,
  standDevice,
  standPicture,
  standSurface,
} from './stand-ins';

/*
 * A run's result, between its pixels and its file (its steps' thumbnails
 * are read back meanwhile), stays open whatever the memory budget says:
 * let go there, the GPU's pool gave its picture to another one, and the
 * file was made of that one's pixels.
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
vi.mock('../../src/render/gpu/fused', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/fused')>()),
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
  useScratch(null);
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
