import { afterEach, describe, expect, it } from 'vitest';

import { setMemoryBudget, trim } from '../../src/render/cache';
import { boardGoesOn, boardSoFarAt } from '../../src/render/pipeline';
import type { StepJob } from '../../src/render/protocol';
import {
  type BoardSoFar,
  NO_SETTINGS,
  type PhotoState,
  photos,
} from '../../src/render/state';
import { standDevice, standSurface } from './stand-ins';

/*
 * A layer on a board computed again goes on from the board's own picture
 * after the layer under it, kept by that layer's step, instead of drawing
 * the board from its first layer again (G5's live path): only when that
 * step is still the one computed (its chain) and the layer isn't in a
 * board inside the board, which is drawn whole. Those pictures go first
 * when memory runs short.
 */

const { device } = standDevice();
const surface = () => standSurface(device, new Float32Array(400), 10, 10);

const onBoard = (id: string, nested?: string): StepJob => ({
  id,
  enabled: true,
  layers: [],
  board: 'b',
  ...(nested ? { nested: [{ board: nested }] } : {}),
});

const JOBS: StepJob[] = [
  { id: 'under', enabled: true, layers: [] },
  onBoard('b0'),
  onBoard('b1'),
  onBoard('b2'),
  { id: 'over', enabled: true, layers: [] },
];
const CHAINS = ['c0', 'c1', 'c2', 'c3', 'c4'];

const keptBy = (chain: string, board?: BoardSoFar) =>
  new Map([['b1', { chain, ...(board ? { board } : {}) }]]);

afterEach(() => {
  photos.clear();
  setMemoryBudget(1024 * 1024 * 1024);
});

describe('a board going on from the layer under the one changed', () => {
  it('goes on from the step before’s own picture of the board, kept for its chain', () => {
    const board = {
      surface: surface(),
      settings: NO_SETTINGS,
      failed: [{ stepId: 'b0', why: 'x' }],
    };
    expect(boardSoFarAt(JOBS, CHAINS, keptBy('c2', board), 1, 3)).toEqual({
      board,
      at: 2,
    });
  });

  it('draws the board from its first when there is nothing to go on from', () => {
    const board = { surface: surface(), settings: NO_SETTINGS, failed: [] };
    // The board's first step; one changed since; one let go.
    expect(boardSoFarAt(JOBS, CHAINS, keptBy('c1', board), 1, 1)).toBe(
      undefined,
    );
    expect(boardSoFarAt(JOBS, CHAINS, keptBy('old', board), 1, 3)).toBe(
      undefined,
    );
    expect(
      boardSoFarAt(
        JOBS,
        CHAINS,
        keptBy('c2', { surface: null, settings: NO_SETTINGS, failed: [] }),
        1,
        3,
      ),
    ).toBe(undefined);
    // A layer in a board inside the board.
    const nested = JOBS.map((job) =>
      job.id === 'b2' ? onBoard('b2', 'inner') : job,
    );
    expect(boardSoFarAt(nested, CHAINS, keptBy('c2', board), 1, 3)).toBe(
      undefined,
    );
  });

  it('is kept only where the board goes on', () => {
    expect(JOBS.map((_, index) => boardGoesOn(JOBS, index))).toEqual([
      false,
      true,
      true,
      false,
      false,
    ]);
  });

  it('lets a board’s picture so far go before any step’s pixels', () => {
    const step = surface();
    const preview = surface();
    const board = surface();
    const photo = {
      blob: new Blob(),
      sourceType: 'image/png',
      source: surface(),
      decoding: null,
      size: { width: 10, height: 10 },
      proxy: null,
      previews: new Map([
        [
          'b1',
          {
            chain: 'c2',
            surface: preview,
            settings: NO_SETTINGS,
            used: 1,
            board: { surface: board, settings: NO_SETTINGS, failed: [] },
          },
        ],
      ]),
      wake: null,
      revision: 0,
      jobs: JOBS,
      chains: CHAINS,
      steps: new Map([
        [
          'b2',
          {
            chain: 'c3',
            surface: step,
            settings: NO_SETTINGS,
            report: Promise.resolve({
              stepId: 'b2',
              chain: 'c3',
              width: 10,
              height: 10,
              thumb: new Blob(),
              passthrough: false,
            }),
            used: 1,
          },
        ],
      ]),
      reports: new Map(),
      computing: new Map(),
      previewing: new Map(),
      replaced: new Set(),
      final: null,
      output: null,
      queue: Promise.resolve(),
      used: 1,
      dropped: false,
    } satisfies PhotoState;
    photos.set('photo', photo);
    // Room for all but one picture of 400 bytes.
    setMemoryBudget(3 * 400 * 4);
    trim();
    expect(photo.previews.get('b1')?.board?.surface).toBeNull();
    expect(photo.previews.get('b1')?.surface).toBe(preview);
    expect(photo.steps.get('b2')?.surface).toBe(step);
  });
});
