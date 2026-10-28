import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setMemoryBudget, trim, useScratch } from '../../src/render/cache';
import { chainsOf } from '../../src/render/pipeline';
import {
  CHANGED_MEANWHILE,
  type StepJob,
  type WorkerMessage,
  type WorkerRequest,
} from '../../src/render/protocol';
import {
  type PhotoState,
  photos,
  untilRead,
  waitingOn,
} from '../../src/render/state';
import {
  bitsOf,
  floatsOfStand,
  openStand,
  type Stand,
  standDevice,
  standSurface,
} from './stand-ins';

// The worker answers on `self`, which Vitest has not: what it posts is kept.
const sent = vi.hoisted(() => {
  const sent: WorkerMessage[] = [];
  (globalThis as { self?: unknown }).self = {
    postMessage: (message: WorkerMessage) => sent.push(message),
    onmessage: null,
  };
  return sent;
});
// Pictures on a stand-in device (Vitest has no GPU).
const gpu = vi.hoisted(() => ({ device: null as GPUDevice | null }));
vi.mock('../../src/render/gpu/device', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/device')>()),
  gpuDevice: async () => gpu.device,
  onSteadyDevice: <T>(work: () => Promise<T>) => work(),
}));
// A stand-in picture measured as the GPU would read it, at its size.
vi.mock('../../src/render/gpu/readout', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/readout')>()),
  measuredFloatsOf: async (_: GPUDevice, picture: Stand) => ({
    width: picture.width,
    height: picture.height,
    data: picture.floats.slice(),
  }),
}));
// Its file: what a run ends with, nothing encoded.
vi.mock('../../src/render/export/output', async (actual) => ({
  ...(await actual<typeof import('../../src/render/export/output')>()),
  encodeOutput: async () => ({
    blob: null,
    width: 4,
    height: 3,
    thumb: null,
    tiles: [],
  }),
}));
const { device } = standDevice();
gpu.device = device;

/*
 * The render worker's answers to what is asked of a photo between its
 * results, as the window gets them (round 6): a run only for its file
 * keeps its result till the photo closes, so what is read of it right
 * after (its measures) never waits on memory; and nothing asked waits for
 * good on a photo no run will change: it says so instead.
 */

const scope = globalThis as unknown as {
  self: { onmessage: (event: { data: WorkerRequest }) => void };
};
const ask = (data: WorkerRequest) => scope.self.onmessage({ data });

const replyTo = (id: number) =>
  vi.waitFor(
    () => {
      const reply = sent.find(
        (message) => message.type === 'reply' && message.id === id,
      );
      if (!reply) throw new Error(`No reply to ${id} yet.`);
      return reply as Extract<WorkerMessage, { type: 'reply' }>;
    },
    { timeout: 2000 },
  );

beforeAll(async () => {
  await import('../../src/render/worker');
});

afterEach(() => {
  photos.clear();
  sent.length = 0;
  useScratch(null);
  setMemoryBudget(1024 * 1024 * 1024);
});

/** A step showing photo `id` (an image layer). */
const showing = (id: string): StepJob => ({
  id: 'image',
  enabled: true,
  layers: [{ id: 'layer', kind: 'image', props: { photos: [id] } }],
});

const filled = (value: number) => new Float32Array(48).fill(value);

/**
 * Photo `render:file`, whose step shows photo `b`, run (its result
 * `made`), and `b`, the newest photo; with no scratch.
 */
function readingAnother(keep: boolean) {
  const made = standSurface(device, filled(0.25), 4, 3);
  const b = openStand(photos, 'b', 2, standSurface(device, filled(0), 4, 3));
  b.final = { chain: 'b first', surface: b.source };
  const file = openStand(
    photos,
    'render:file',
    1,
    standSurface(device, filled(0), 4, 3),
  );
  file.jobs = [showing('b')];
  file.chains = chainsOf(file.jobs);
  file.final = { chain: file.chains[0], surface: made };
  file.keep = keep;
  return { b, file, made };
}

describe('measuring a run for its file right after it', () => {
  it('answers with its result, though it was let go and a photo it read changed since', async () => {
    const { b, file, made } = readingAnother(true);
    // Memory runs short: everything but the newest photo goes.
    setMemoryBudget(1);
    trim();
    expect(file.source).toBeNull();
    // b shows another result now.
    b.final = { chain: 'b edited', surface: b.source };
    ask({
      type: 'measure',
      id: 1,
      photoId: 'render:file',
      parts: [{ area: { x: 0, y: 0, width: 1, height: 1 }, longestSide: 4 }],
    });
    const reply = await replyTo(1);
    expect(reply.error).toBeUndefined();
    const { parts } = reply.value as { parts: { data: Float32Array }[] };
    expect(bitsOf(parts[0].data)).toEqual(bitsOf(floatsOfStand(made)));
  });

  it('says it changed meanwhile, never waiting for good, when its result was let go', async () => {
    const { b } = readingAnother(false);
    setMemoryBudget(1);
    trim();
    b.final = { chain: 'b edited', surface: b.source };
    ask({
      type: 'measure',
      id: 2,
      photoId: 'render:file',
      parts: [{ area: { x: 0, y: 0, width: 1, height: 1 }, longestSide: 4 }],
    });
    expect((await replyTo(2)).error).toBe(CHANGED_MEANWHILE);
  });
});

describe('a run asked of a photo', () => {
  it('is pending till it ends, then what waits on the photo asks again; its last failure is no answer meanwhile', async () => {
    const photo = openStand(
      photos,
      'render:file',
      1,
      standSurface(device, filled(0.5), 4, 3),
    );
    photo.failed = { photoId: 'render:file', why: 'It failed before.' };
    ask({
      type: 'run',
      photoId: 'render:file',
      revision: 1,
      steps: [],
      preview: false,
      keep: true,
    });
    expect(photo.pending).toBe(1);
    expect(photo.failed).toBeNull();
    // Waits on the photo while its run goes on: answered as it ends.
    const asked = untilRead(() =>
      photo.output
        ? Promise.resolve('ended')
        : Promise.reject(waitingOn(photo)),
    );
    await expect(asked).resolves.toBe('ended');
    expect(photo.pending).toBe(0);
    expect(sent.some((message) => message.type === 'output')).toBe(true);
    // Its result stays as memory runs short.
    expect(photo.keep).toBe(true);
    const result = photo.final?.surface;
    expect(result).toBeTruthy();
    setMemoryBudget(1);
    trim();
    expect(photo.final?.surface).toBe(result);
  });

  for (const size of ['small', 'large'] as const) {
    it(`whose step reads a photo between results waits for it, neither failing nor skipping it, till a newer run ends it (${size})`, async () => {
      // b's steps changed and its last result is gone: its run goes on.
      const b = openStand(
        photos,
        'b',
        1,
        standSurface(device, filled(0), 4, 3),
      );
      b.jobs = [{ id: 'edit', enabled: true, layers: [] }];
      b.chains = ['b new'];
      b.final = { chain: 'b old', surface: null };
      b.pending = 1;
      const a = openStand(
        photos,
        'a',
        2,
        standSurface(device, filled(0.5), 4, 3),
      );
      if (size === 'large') {
        // Previewed first, on its smaller copy.
        a.size = { width: 6000, height: 4000 };
        a.proxy = standSurface(device, filled(0.5), 4, 3);
      }
      // A step of its own, then one showing b.
      const steps = [{ id: 'own', enabled: true, layers: [] }, showing('b')];
      ask({ type: 'run', photoId: 'a', revision: 1, steps });
      await new Promise((settle) => setTimeout(settle, 20));
      expect(
        sent.filter(({ type }) => type === 'failed' || type === 'output'),
      ).toEqual([]);
      expect(a.pending).toBe(1);
      // A large photo's preview waits too: nothing at full size meanwhile.
      if (size === 'large') expect([...a.steps.keys()]).toEqual([]);
      // A newer run of a, reading nothing: the waiting one ends for it.
      ask({ type: 'run', photoId: 'a', revision: 2, steps: [] });
      await vi.waitFor(() => {
        if (a.pending) throw new Error('Its runs go on.');
      });
      expect(
        sent
          .filter(({ type }) => type === 'failed' || type === 'output')
          .map((message) => [
            message.type,
            'revision' in message && message.revision,
          ]),
      ).toEqual([['output', 2]]);
    });
  }

  it('that fails for a photo its step reads says which photo failed, and why, once', async () => {
    // c failed; b failed for it in turn; its result is gone.
    const b = openStand(photos, 'b', 1, standSurface(device, filled(0), 4, 3));
    b.jobs = [showing('c')];
    b.chains = ['b new'];
    b.final = { chain: 'b old', surface: null };
    b.failed = { photoId: 'c', why: 'c failed to compute.' };
    const a = openStand(photos, 'a', 2, standSurface(device, filled(0), 4, 3));
    ask({
      type: 'run',
      photoId: 'a',
      revision: 1,
      steps: [showing('b')],
      preview: false,
    });
    await a.queue;
    const failed = sent.find((message) => message.type === 'failed');
    expect(failed).toEqual({
      type: 'failed',
      photoId: 'a',
      revision: 1,
      error: 'A photo this reads failed: c failed to compute.',
      read: { photoId: 'c', why: 'c failed to compute.' },
    });
    expect(a.failed).toEqual({ photoId: 'c', why: 'c failed to compute.' });
  });

  it('that meets a photo no run will change asks again once, then says so', async () => {
    const b: PhotoState = openStand(
      photos,
      'b',
      1,
      standSurface(device, filled(0), 4, 3),
    );
    let asks = 0;
    await expect(
      untilRead(() => {
        asks++;
        return Promise.reject(waitingOn(b));
      }),
    ).rejects.toThrow(CHANGED_MEANWHILE);
    expect(asks).toBe(2);
  });
});
