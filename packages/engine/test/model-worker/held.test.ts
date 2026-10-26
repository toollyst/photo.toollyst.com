import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  type Footprint,
  HeldModels,
  type Opened,
  onnxFootprint,
  RUN_COPIES,
} from '../../src/model-worker/held';

/*
 * The models the model worker keeps loaded (RT-186): what each holds counts
 * in the engine's one budget, the least recently used idle ones go first
 * when it is short or after a while unused, never one in a run, and a model
 * let go opens again from the device's files when next asked.
 *
 * The runner is a stand-in: a "model" doubles its inputs, opening and
 * letting go are counted.
 */

const MB = 1024 * 1024;

/** A stand-in runner: opens models of `weights` bytes on the GPU, counting opens and releases. */
function runner(weights = 100 * MB) {
  const opened: string[] = [];
  const released: string[] = [];
  const open =
    (key: string) =>
    async (
      expect: (footprint: Footprint) => void,
    ): Promise<Opened<(input: number[]) => number[]>> => {
      expect(onnxFootprint(weights, true, 'ort.webgpu'));
      opened.push(key);
      return {
        value: (input) => input.map((n) => n * 2),
        release: () => {
          released.push(key);
        },
      };
    };
  return { opened, released, open };
}

/** A work that runs a model until told to end. */
function held<T>() {
  let end = () => {};
  const ended = new Promise<void>((resolve) => {
    end = resolve;
  });
  return {
    end,
    work: async (value: T) => {
      await ended;
      return value;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
});

describe('the models the model worker keeps', () => {
  it('estimates a model from its weights and its runner', () => {
    const weights = 100 * MB;
    // On the GPU: the weights once there, their bytes in the runtime's memory while it opens.
    expect(onnxFootprint(weights, true, 'gpu')).toEqual({
      heap: 'gpu',
      inHeap: 0,
      opening: 2 * weights,
      onGpu: weights,
      runsOn: 'gpu',
    });
    // On the CPU: the weights and the kernels' packed copy, the file too while it opens.
    expect(onnxFootprint(weights, false, 'wasm')).toEqual({
      heap: 'wasm',
      inHeap: 2 * weights,
      opening: weights,
      onGpu: 0,
      runsOn: 'heap',
    });
  });

  it('counts what it holds: the GPU part, each runtime memory at its high-water mark, and what runs leave', async () => {
    const models = new HeldModels();
    const { open } = runner(100 * MB);
    await models.use('a#0', open('a'), async (_, ran) => ran(10 * MB));
    // 100 MB of weights on the GPU, 40 MB a run left; 200 MB in the memory it opened in.
    expect(models.held()).toEqual({
      bytes: 100 * MB + RUN_COPIES * 10 * MB + 200 * MB,
      idle: 100 * MB + RUN_COPIES * 10 * MB,
    });
  });

  it('lets go of the least recently used idle model first', async () => {
    vi.useFakeTimers();
    const models = new HeldModels();
    const { open, released } = runner();
    for (const key of ['a', 'b', 'c']) {
      await models.use(`${key}#0`, open(key), (value) => value);
      vi.advanceTimersByTime(1000);
    }
    // a is used again: b is now the oldest.
    await models.use('a#0', open('a'), (value) => value);
    models.makeRoom(1);
    expect(released).toEqual(['b']);
    models.makeRoom(150 * MB);
    expect(released).toEqual(['b', 'c', 'a']);
  });

  it('never lets go of a model in a run', async () => {
    const models = new HeldModels();
    const { open, released } = runner();
    await models.use('a#0', open('a'), (value) => value);
    const running = held<(input: number[]) => number[]>();
    const run = models.use('b#0', open('b'), running.work);
    await settle();
    expect(models.held().idle).toBe(100 * MB);
    models.makeRoom(Number.POSITIVE_INFINITY);
    expect(released).toEqual(['a']);
    // Nor when it sits unused for long, while it runs.
    models.letGoIdle(0);
    expect(released).toEqual(['a']);
    running.end();
    await run;
    models.makeRoom(1);
    expect(released).toEqual(['a', 'b']);
  });

  it('never lets go of a model while it opens', async () => {
    const models = new HeldModels();
    let opened = () => {};
    const released: string[] = [];
    const run = models.use(
      'a#0',
      async (expect) => {
        expect(onnxFootprint(100 * MB, true, 'gpu'));
        await new Promise<void>((resolve) => {
          opened = resolve;
        });
        return { value: 1, release: () => void released.push('a') };
      },
      (value) => value,
    );
    await settle();
    models.makeRoom(Number.POSITIVE_INFINITY);
    opened();
    expect(await run).toBe(1);
    expect(released).toEqual([]);
  });

  it('opens a model let go again, and it gives the same result', async () => {
    const models = new HeldModels();
    const { open, opened, released } = runner();
    const first = await models.use('a#0', open('a'), (double) =>
      double([1, 2, 3]),
    );
    models.makeRoom(1);
    expect(released).toEqual(['a']);
    expect(models.held().idle).toBe(0);
    const again = await models.use('a#0', open('a'), (double) =>
      double([1, 2, 3]),
    );
    expect(again).toEqual(first);
    expect(opened).toEqual(['a', 'a']);
  });

  it('lets go of models unused for a while', async () => {
    vi.useFakeTimers();
    const models = new HeldModels({ idleMs: 60_000 });
    const { open, released } = runner();
    await models.use('a#0', open('a'), (value) => value);
    vi.advanceTimersByTime(30_000);
    await models.use('b#0', open('b'), (value) => value);
    vi.advanceTimersByTime(30_000);
    expect(released).toEqual(['a']);
    vi.advanceTimersByTime(30_000);
    expect(released).toEqual(['a', 'b']);
  });

  it('lets go of a removed model once its run ends', async () => {
    const models = new HeldModels();
    const { open, released } = runner();
    const running = held<(input: number[]) => number[]>();
    const run = models.use('a#0', open('a'), running.work);
    await settle();
    models.drop((key) => key.startsWith('a#'));
    expect(released).toEqual([]);
    // Still held while it runs.
    expect(models.held().bytes).toBeGreaterThan(200 * MB);
    running.end();
    await run;
    expect(released).toEqual(['a']);
  });

  it('a model that fails to open is not kept', async () => {
    const models = new HeldModels();
    await expect(
      models.use(
        'a#0',
        async () => {
          throw new Error('no file');
        },
        (value) => value,
      ),
    ).rejects.toThrow('no file');
    const { open, opened } = runner();
    await models.use('a#0', open('a'), (value) => value);
    expect(opened).toEqual(['a']);
  });
});
