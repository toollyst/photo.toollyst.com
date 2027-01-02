import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { underOf } from '../../src/render/bake';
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

/*
 * A layer's steps are drawn together, over and over as each is added: every
 * one of them that couldn't be drawn is said, by its own id and with its
 * own reason, not only the first of them (E-12).
 */

class StandInBitmap {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  close() {}
}

beforeEach(() => {
  vi.stubGlobal('ImageBitmap', StandInBitmap);
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
      getContext = () =>
        new Proxy(
          {},
          {
            get: (_, key) => () =>
              key === 'getTransform'
                ? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
                : undefined,
          },
        );
      convertToBlob = async () => new Blob();
      transferToImageBitmap = () => new StandInBitmap(this.width, this.height);
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  photos.clear();
});

const picture = () => new StandInBitmap(40, 40) as unknown as ImageBitmap;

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
  return {
    blob: new Blob(),
    sourceType: 'image/png',
    source: picture(),
    decoding: null,
    size: { width: 40, height: 40 },
    proxy: null,
    previews: new Map(),
    previewing: new Map(),
    wake: null,
    revision: 1,
    jobs,
    chains: chainsOf(jobs),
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
    const base = { bitmap: picture(), settings: NO_SETTINGS };
    await computeBoard(base, JOBS, work, 1);
    expect(heard).toEqual(FAILED);
  });

  it('are the photo’s, though only the layer’s last step was computed', async () => {
    const jobs = [...JOBS, bad('alone', 'three')];
    const photo = photoOf(jobs);
    photos.set('photo', photo);
    await pixelsAt(photo, jobs.length - 1, {
      live: () => true,
      status: () => {},
    });
    expect(failuresOf(photo)).toEqual([
      ...FAILED,
      { stepId: 'alone', why: 'Unknown layer "three".' },
    ]);
  });
});

describe('steps drawn apart from a run (a bake, a proposal)', () => {
  it('are each heard, drawn on a clear picture', async () => {
    const { heard, work } = listening();
    await drawOnClear(JOBS, picture(), work, 1);
    expect(heard).toEqual(FAILED);
  });

  it('are heard when the run already drew them, those asked for alone', async () => {
    const jobs = [bad('one', 'one'), bad('two', 'two')];
    const photo = photoOf(jobs);
    photos.set('photo', photo);
    const quiet: Work = { live: () => true, status: () => {} };
    await pixelsAt(photo, 1, quiet);
    const { heard, work } = listening();
    await underOf(photo, jobs.slice(0, 1), work);
    expect(heard).toEqual([{ stepId: 'one', why: 'Unknown layer "one".' }]);
  });

  it('say what they clip by as their own failure', async () => {
    const { heard, work } = listening();
    const clipped: StepJob = {
      id: 'clipped',
      enabled: true,
      layers: [
        {
          id: 'clipped-layer',
          kind: 'shape',
          props: { mask: 'layer', maskLayer: 'by' },
        },
      ],
      clips: { by: [bad('by', 'one')] },
    };
    await drawOnClear([clipped], picture(), work, 1);
    // By its own id, never the clip's (the stand-in canvas has no pixels
    // for the mask itself, which fails after it).
    expect(heard[0]).toEqual({
      stepId: 'clipped',
      why: 'Unknown layer "one".',
    });
    expect(heard.map((each) => each.stepId)).not.toContain('by');
  });
});
