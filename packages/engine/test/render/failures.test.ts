import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chainsOf,
  computeBoard,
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
      getContext = () => new Proxy({}, { get: () => () => {} });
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
    const photo = {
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
