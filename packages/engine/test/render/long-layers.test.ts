import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { levelSink, runTiles, type TileModel } from '../../src/core/tiles';
import type { LayerRenderer } from '../../src/layers/define';
import { renderers } from '../../src/layers/renderers';
import {
  computeBoard,
  computeWith,
  pixelsAt,
  stepWork,
} from '../../src/render/pipeline';
import type { StepJob } from '../../src/render/protocol';
import { unlessReplaced } from '../../src/render/run';
import {
  NO_SETTINGS,
  type PhotoState,
  photos,
  replaceRuns,
  STALE,
  type Work,
} from '../../src/render/state';
import type { Pixels } from '../../src/retouch/pixels';

/*
 * A long layer (denoise, the user's 2026-10-26 exception to the 1 s
 * budget): it says how far it is, tile by tile, and a newer run stops it
 * between tiles only when it no longer wants it (its values changed, it
 * went); a newer run that changed only what is above it lets it carry on.
 * The model is a stand-in whose tiles come back when the test says.
 */

class StandInBitmap {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  close() {}
}

beforeAll(() => {
  // What `toBitmap` tells a bitmap by, in Node.
  (globalThis as { ImageBitmap?: unknown }).ImageBitmap ??= StandInBitmap;
});

/** A model whose tiles come back when the test says. */
function heldModel() {
  const asked: (() => void)[] = [];
  const model: TileModel = (planes) =>
    new Promise((resolve) => asked.push(() => resolve(planes)));
  return { asked, model };
}

const settle = () => new Promise((done) => setTimeout(done, 0));

/** Denoise stood in for: a run of tiles over a picture, the input handed back. */
function standInDenoise(model: TileModel): LayerRenderer<never> {
  return async (input, _props, context) => {
    const picture: Pixels = {
      width: 400,
      height: 40,
      data: new Uint8ClampedArray(400 * 40 * 4),
    };
    await runTiles(
      picture,
      { tile: 64, overlap: 12, scale: 1, factor: 1, fixed: true },
      model,
      levelSink(400, 40),
      { progress: context.progress, check: context.check },
    );
    return input;
  };
}

const step: StepJob = {
  id: 'denoise',
  enabled: true,
  layers: [{ id: 'layer', kind: 'denoise', props: { strength: 100 } }],
};

/** An open photo whose last run has the denoise step, `chain`. */
function photoWith(chain: string): PhotoState {
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source: null,
    decoding: null,
    size: { width: 400, height: 40 },
    proxy: null,
    previews: new Map(),
    previewing: new Map(),
    wake: null,
    revision: 1,
    jobs: [step],
    chains: [chain],
    steps: new Map(),
    reports: new Map(),
    computing: new Map(),
    final: null,
    output: null,
    queue: Promise.resolve(),
    replaced: new Set(),
    used: 0,
    dropped: false,
  } as unknown as PhotoState;
  photos.set('photo', photo);
  return photo;
}

const original = renderers.denoise;
afterEach(() => {
  renderers.denoise = original;
  photos.clear();
});

/** Computes the denoise step for the run at `revision`, telling `said`. */
function compute(photo: PhotoState, revision: number, said: number[][]) {
  const work: Work = {
    live: () => photo.revision === revision && !photo.dropped,
    status: () => {},
    progress: (done, total) => said.push([done, total]),
  };
  return computeWith(
    {
      bitmap: new StandInBitmap(400, 40) as unknown as ImageBitmap,
      settings: NO_SETTINGS,
    },
    step,
    stepWork(photo, 0, photo.chains[0], work),
    1,
  );
}

describe('a long layer', () => {
  it('says how far it is, tile by tile, to the end', async () => {
    const { asked, model } = heldModel();
    renderers.denoise = standInDenoise(model) as typeof original;
    const photo = photoWith('denoise at 100');
    const said: number[][] = [];
    const running = compute(photo, 1, said);
    for (let tile = 0; tile < 12; tile++) {
      await settle();
      asked[tile]?.();
    }
    const done = await running;
    expect(done.error).toBeUndefined();
    expect(said.map(([done]) => done)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(said.every(([, total]) => total === 8)).toBe(true);
  });

  it('stops between tiles when a newer run changes it, and is not shown as failed', async () => {
    const { asked, model } = heldModel();
    renderers.denoise = standInDenoise(model) as typeof original;
    const photo = photoWith('denoise at 100');
    const said: number[][] = [];
    const running = compute(photo, 1, said);
    running.catch(() => {});
    await settle();
    asked[0]();
    await settle();
    expect(said).toEqual([
      [0, 8],
      [1, 8],
    ]);
    // A newer run: denoise at 50 is another chain at its place.
    photo.revision = 2;
    photo.chains = ['denoise at 50'];
    asked[1]();
    await expect(running).rejects.toBe(STALE);
    await settle();
    // Nothing more went to the model, and nothing was said once it was
    // no longer wanted.
    expect(asked).toHaveLength(3);
    expect(said.at(-1)).toEqual([1, 8]);
  });

  it('carries on for a newer run that changed only what is above it', async () => {
    const { asked, model } = heldModel();
    renderers.denoise = standInDenoise(model) as typeof original;
    const photo = photoWith('denoise at 100');
    const said: number[][] = [];
    const running = compute(photo, 1, said);
    await settle();
    asked[0]();
    // A newer run with a slider above: the same chain at its place.
    photo.revision = 2;
    for (let tile = 1; tile < 12; tile++) {
      await settle();
      asked[tile]?.();
    }
    const done = await running;
    expect(done.error).toBeUndefined();
    expect(said.at(-1)).toEqual([8, 8]);
  });

  it('stops when the layer is removed, or the photo closes', async () => {
    const { asked, model } = heldModel();
    renderers.denoise = standInDenoise(model) as typeof original;
    const photo = photoWith('denoise at 100');
    const running = compute(photo, 1, []);
    running.catch(() => {});
    await settle();
    asked[0]();
    photo.dropped = true;
    asked[1]();
    await expect(running).rejects.toBe(STALE);
  });
});

describe('a run that is replaced', () => {
  it('lets go of what it waits on at once; the work goes on for whoever wants it', async () => {
    const photo = photoWith('any');
    let finish = (_value: string) => {};
    const work = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const waiting = unlessReplaced(photo, () => photo.revision === 1, work);
    waiting.catch(() => {});
    // The worker's `run` message for a newer run.
    photo.revision = 2;
    replaceRuns(photo);
    await expect(waiting).rejects.toBe(STALE);
    expect(photo.replaced.size).toBe(0);
    // The newer run joins the same work and has its result.
    const joined = unlessReplaced(photo, () => photo.revision === 2, work);
    finish('denoised');
    await expect(joined).resolves.toBe('denoised');
    expect(photo.replaced.size).toBe(0);
  });

  it('is replaced already when it starts after a newer one came', async () => {
    const photo = photoWith('any');
    await expect(
      unlessReplaced(photo, () => false, new Promise(() => {})),
    ).rejects.toBe(STALE);
  });
});

describe('a step the run before kept as it was replaced', () => {
  it('is reported by the run that takes it up, its error with it', async () => {
    const photo = photoWith('denoise at 100');
    const report = {
      stepId: step.id,
      chain: 'denoise at 100',
      width: 400,
      height: 40,
      thumb: new Blob(),
      passthrough: true,
      error: 'It could not be drawn.',
    };
    // The replaced run: it keeps the step, then ends as stale.
    let end = () => {};
    const replaced = new Promise<never>((_, reject) => {
      end = () => {
        photo.steps.set(step.id, {
          chain: report.chain,
          bitmap: new StandInBitmap(400, 40) as unknown as ImageBitmap,
          settings: NO_SETTINGS,
          report,
          used: 0,
        });
        photo.computing.delete(report.chain);
        reject(STALE);
      };
    });
    photo.computing.set(report.chain, replaced);
    const told: unknown[] = [];
    const taken = pixelsAt(photo, 0, {
      live: () => true,
      status: () => {},
      report: (each) => told.push(each),
    });
    end();
    await taken;
    expect(told).toEqual([report]);
  });
});

describe('a board whose mask was being drawn as its run was replaced', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ends as stale, never keeping that as the board’s own error', async () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(
          readonly width: number,
          readonly height: number,
        ) {}
        getContext = () => new Proxy({}, { get: () => () => {} });
        transferToImageBitmap = () =>
          new StandInBitmap(this.width, this.height);
      },
    );
    const below: StepJob = { id: 'below', enabled: true, layers: [] };
    const board: StepJob = {
      id: 'board',
      enabled: true,
      board: 'group',
      layers: [
        {
          id: 'layer',
          kind: 'board',
          props: { mask: 'layer', maskLayer: 'below' },
        },
      ],
      clips: { below: [below] },
    };
    // Wanted while its layers are drawn; replaced by its mask's.
    const answers = [true];
    const work: Work = {
      live: () => answers.shift() ?? false,
      status: () => {},
    };
    const base = {
      bitmap: new StandInBitmap(40, 40) as unknown as ImageBitmap,
      settings: NO_SETTINGS,
    };
    await expect(computeBoard(base, [board], work, 1)).rejects.toBe(STALE);
  });
});
