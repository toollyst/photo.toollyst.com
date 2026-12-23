import { afterEach, describe, expect, it, vi } from 'vitest';
import { underOf } from '../../src/render/bake';
import type { Picture } from '../../src/render/gpu/picture';
import {
  chainsOf,
  computeBoard,
  drawOnClear,
  failuresOf,
  pixelsAt,
} from '../../src/render/pipeline';
import type { StepFailure, StepJob } from '../../src/render/protocol';
import {
  NO_SETTINGS,
  type PhotoState,
  photos,
  type Work,
} from '../../src/render/state';
import {
  openStand,
  standDevice,
  standPicture,
  standSurface,
} from './stand-ins';

/*
 * A layer's steps are drawn together, over and over as each is added: every
 * one of them that couldn't be drawn is said, by its own id and with its
 * own reason, not only the first of them (E-12).
 */

const gpu = vi.hoisted(() => ({ device: null as GPUDevice | null }));
vi.mock('../../src/render/gpu/device', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/device')>()),
  gpuDevice: async () => gpu.device,
}));
// Pictures stood in for (Vitest has no GPU).
const blank = ({ width, height }: { width: number; height: number }) =>
  standPicture(new Float32Array(width * height * 4), width, height);
vi.mock('../../src/render/gpu/empty', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/empty')>()),
  emptyPicture: (_: GPUDevice, width: number, height: number) =>
    blank({ width, height }),
}));
vi.mock('../../src/render/gpu/blend', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/blend')>()),
  blendPictures: (_: GPUDevice, on: Picture) => blank(on),
}));
vi.mock('../../src/render/gpu/readout', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/readout')>()),
  thumbnailFileOf: async () => new Blob(),
}));
const { device } = standDevice();
gpu.device = device;

afterEach(() => photos.clear());

const picture = () => standSurface(device, new Float32Array(4 * 3 * 4), 4, 3);

/** A step of board `on` whose layer is of no kind there is: it can't be drawn. */
const bad = (id: string, kind: string, on: Partial<StepJob> = {}): StepJob => ({
  id,
  enabled: true,
  layers: [{ id: `${id}-layer`, kind, props: {} }],
  ...on,
});
const own = (id: string, on: Partial<StepJob>): StepJob => ({
  id,
  enabled: true,
  layers: [{ id: `${id}-layer`, kind: 'board', props: {} }],
  ...on,
});

const card = { board: 'card' };
const inner = { board: 'card', nested: [{ board: 'inner' }] };
const JOBS: StepJob[] = [
  own('card-own', card),
  bad('first', 'one', card),
  bad('second', 'two', card),
  own('inner-own', inner),
  bad('in-inner', 'one', inner),
  { id: 'fine', enabled: true, layers: [], ...card },
];
const FAILED: StepFailure[] = [
  { stepId: 'first', why: 'Unknown layer "one".' },
  { stepId: 'second', why: 'Unknown layer "two".' },
  { stepId: 'in-inner', why: 'Unknown layer "one".' },
];

/** An open photo running `jobs`, none computed yet. */
function photoOf(jobs: StepJob[]): PhotoState {
  const photo = openStand(photos, 'photo', 1, picture());
  photo.jobs = jobs;
  photo.chains = chainsOf(jobs);
  return photo;
}

/** Work that keeps what it hears failed. */
function listening() {
  const heard: StepFailure[] = [];
  const work: Work = {
    live: () => true,
    status: () => {},
    failed: (stepId, why) => heard.push({ stepId, why }),
  };
  return { heard, work };
}

describe('the steps of a layer that couldn’t be drawn', () => {
  it('are each heard, those of a layer in it too', async () => {
    const heard: StepFailure[] = [];
    const work: Work = {
      live: () => true,
      status: () => {},
      failed: (stepId, why) => heard.push({ stepId, why }),
    };
    const base = { surface: picture(), settings: NO_SETTINGS };
    await computeBoard(base, JOBS, work, 1);
    expect(heard).toEqual(FAILED);
  });

  it('are the photo’s, though only the layer’s last step was computed', async () => {
    const jobs = [...JOBS, bad('alone', 'three')];
    const photo = photoOf(jobs);
    await pixelsAt(photo, jobs.length - 1, {
      live: () => true,
      status: () => {},
    });
    expect(await failuresOf(photo)).toEqual([
      ...FAILED,
      { stepId: 'alone', why: 'Unknown layer "three".' },
    ]);
  });

  it('are all said where the layer goes on from what is kept of it', async () => {
    const photo = photoOf(JOBS);
    const work: Work = { live: () => true, status: () => {} };
    // Its steps one at a time, as they are added: the last goes on from the one before.
    for (let index = 0; index < JOBS.length; index++) {
      await pixelsAt(photo, index, work);
    }
    expect(photo.steps.get('in-inner')?.board?.surface).toBeTruthy();
    expect(await failuresOf(photo)).toEqual(FAILED);
  });
});

describe('steps drawn apart from a run (a bake, a proposal)', () => {
  it('are each heard, drawn on a clear picture', async () => {
    const { heard, work } = listening();
    await drawOnClear(JOBS, blank({ width: 4, height: 3 }), work, 1);
    expect(heard).toEqual(FAILED);
  });

  it('are heard when the run already drew them, those asked for alone', async () => {
    const jobs = [bad('one', 'one'), bad('two', 'two')];
    const photo = photoOf(jobs);
    const quiet: Work = { live: () => true, status: () => {} };
    await pixelsAt(photo, 1, quiet);
    const { heard, work } = listening();
    await underOf(photo, jobs.slice(0, 1), work);
    expect(heard).toEqual([{ stepId: 'one', why: 'Unknown layer "one".' }]);
  });
});
