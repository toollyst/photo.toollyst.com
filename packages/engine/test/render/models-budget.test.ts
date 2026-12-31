import { afterEach, describe, expect, it } from 'vitest';

import {
  HeldModels,
  type Opened,
  onnxFootprint,
} from '../../src/model-worker/held';
import { held, setMemoryBudget } from '../../src/render/cache';
import {
  forgetElsewhere,
  heldElsewhere,
  holdElsewhere,
} from '../../src/render/memory-budget';
import { type PhotoState, photos } from '../../src/render/state';

/*
 * The models the model worker keeps loaded count in the engine's one memory
 * budget (RT-186, the user 2026-10-24: 70 % of RAM in all, the disk past
 * it): the render worker's cache makes room for them, and asks the model
 * worker to let go of the least recently used idle ones first, before any
 * pixels go.
 *
 * Here the model worker's holdings reach the budget directly; in the app
 * they cross the model port (`held` notes one way, `make-room` the other).
 */

const MB = 1024 * 1024;

const pixels = (bytes: number) =>
  ({ width: bytes / 4, height: 1, close() {} }) as unknown as ImageBitmap;

function open(id: string, used: number, bytes: number): PhotoState {
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source: pixels(bytes),
    decoding: null,
    size: { width: bytes / 4, height: 1 },
    proxy: null,
    previews: new Map(),
    wake: null,
    revision: 0,
    jobs: [],
    chains: [],
    steps: new Map(),
    reports: new Map(),
    tell: null,
    computing: new Map(),
    previewing: new Map(),
    final: null,
    output: null,
    queue: Promise.resolve(),
    replaced: new Set(),
    used,
    dropped: false,
  } satisfies PhotoState;
  photos.set(id, photo);
  return photo;
}

const cacheBytes = () =>
  [...photos.values()]
    .flatMap((photo) => [...held(photo)])
    .reduce((sum, bitmap) => sum + bitmap.width * bitmap.height * 4, 0);

/** Lets the sweeps the budget scheduled run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The model worker's models, telling the budget what they hold as the model port does. */
function modelWorker() {
  const models = new HeldModels();
  models.whenChanged((now) =>
    holdElsewhere('models', now, (bytes) => models.makeRoom(bytes)),
  );
  const released: string[] = [];
  /** Opens model `key` (100 MB of weights on the GPU) and runs it once, across a sweep. */
  const run = (key: string) =>
    models.use(
      `${key}#0`,
      async (expect): Promise<Opened<string>> => {
        expect(onnxFootprint(100 * MB, true, 'ort.webgpu'));
        return { value: key, release: () => void released.push(key) };
      },
      async (value) => {
        await settle();
        return value;
      },
    );
  return { models, released, run };
}

afterEach(() => {
  forgetElsewhere('models');
  photos.clear();
  setMemoryBudget(1024 * 1024 * 1024);
});

// @vitest-isolate: the memory budget and what it holds are the worker's one.
describe('models in the memory budget', () => {
  it('keeps the cache and the models within it as models open one after another', async () => {
    const budget = 500 * MB;
    setMemoryBudget(budget);
    const old = open('old', 1, 100 * MB);
    open('new', 2, 100 * MB);
    const { released, run } = modelWorker();
    for (const key of ['faces', 'cutout', 'sky', 'erase', 'upscale']) {
      await run(key);
      await settle();
      expect(cacheBytes() + heldElsewhere()).toBeLessThanOrEqual(budget);
    }
    // Idle models went first, the least recently used first: no pixels had to.
    expect(released).toEqual(['faces', 'cutout', 'sky', 'erase']);
    expect(old.source).not.toBeNull();
  });

  it('lets pixels go, not a model in a run, when that is what is left', async () => {
    // 200 MB the model worker's memory reached while one opened, 100 MB on the GPU.
    const budget = 350 * MB;
    setMemoryBudget(budget);
    const old = open('old', 1, 100 * MB);
    open('new', 2, 50 * MB);
    const { released, run } = modelWorker();
    await run('cutout');
    await settle();
    expect(cacheBytes() + heldElsewhere()).toBeLessThanOrEqual(budget);
    expect(released).toEqual([]);
    expect(old.source).toBeNull();
  });

  it('counts no more once the model worker stops', async () => {
    setMemoryBudget(500 * MB);
    const { run } = modelWorker();
    await run('cutout');
    expect(heldElsewhere()).toBe(300 * MB);
    forgetElsewhere('models');
    expect(heldElsewhere()).toBe(0);
  });
});
