import { describe, expect, it, vi } from 'vitest';

import { computeBoard } from '../../src/render/pipeline';
import type { StepJob } from '../../src/render/protocol';
import { NO_SETTINGS, STALE, Waiting } from '../../src/render/state';
import { standDevice, standPicture, standSurface } from './stand-ins';

/*
 * A board whose mask meets another photo between results, or a run that
 * replaced it, keeps nothing: never a board's error under its chain.
 */

const gpu = vi.hoisted(() => ({
  device: null as GPUDevice | null,
  mask: null as unknown,
}));
vi.mock('../../src/render/gpu/device', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/device')>()),
  gpuDevice: async () => gpu.device,
}));
vi.mock('../../src/render/gpu/mask', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/mask')>()),
  gpuMaskOf: async () => {
    throw gpu.mask;
  },
}));
// The board's buffer, a stand-in picture (Vitest has no GPU).
vi.mock('../../src/render/gpu/empty', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/empty')>()),
  emptyPicture: (_: GPUDevice, width: number, height: number) =>
    standPicture(new Float32Array(width * height * 4), width, height),
}));
gpu.device = standDevice().device;

const BOARD: StepJob = {
  id: 'board',
  enabled: true,
  layers: [{ id: 'own', kind: 'board', props: {} }],
  board: 'b',
};

describe('a board whose mask', () => {
  for (const [name, thrown] of [
    ['meets a photo between results', new Waiting(null)],
    ['is replaced', STALE],
  ] as const) {
    it(`${name} keeps nothing`, async () => {
      gpu.mask = thrown;
      const base = {
        surface: standSurface(
          gpu.device as GPUDevice,
          new Float32Array(48),
          4,
          3,
        ),
        settings: NO_SETTINGS,
      };
      await expect(
        computeBoard(base, [BOARD], { live: () => true, status: () => {} }, 1),
      ).rejects.toBe(thrown);
    });
  }

  it('fails otherwise as its error, shown', async () => {
    gpu.mask = new Error('The mask failed.');
    const base = {
      surface: standSurface(
        gpu.device as GPUDevice,
        new Float32Array(48),
        4,
        3,
      ),
      settings: NO_SETTINGS,
    };
    const failed = vi.fn();
    const done = await computeBoard(
      base,
      [BOARD],
      { live: () => true, status: () => {}, failed },
      1,
    );
    expect(done.passthrough).toBe(true);
    expect(failed.mock.calls).toEqual([['board', 'The mask failed.']]);
  });
});
