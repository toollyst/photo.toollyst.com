import { insertStep, stepRefs } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

/*
 * A photo that combines another (an image layer, a PDF's pages) whose
 * run the worker ended for the other's new result (STALE: what it read
 * was let go) waits for that result. When the other's run fails instead,
 * it must not wait for ever: it runs again and reads what the other
 * shows, once (never a loop between the two).
 */

const runs = vi.hoisted(() => ({
  asked: [] as string[],
  /** Fails b's run in progress. */
  failB: null as ((error: Error) => void) | null,
}));

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    renderEngine: {
      open: async () => {},
      flush: () => {},
      close: () => {},
      // a's run waits, as the worker leaves a run it ended; b's fails
      // when told to.
      run: (photoId: string) => {
        runs.asked.push(photoId);
        return new Promise((_, reject) => {
          if (photoId === 'b') runs.failB = reject;
        });
      },
    },
  };
});

const { usePhotoStore } = await import('../../src/entities/photo');
const { schedulePipeline } = await import(
  '../../src/entities/photo/model/pipeline'
);

const store = () => usePhotoStore.getState();

const asset = {
  blob: new Blob(['source'], { type: 'image/png' }),
  url: '',
  thumbUrl: '',
  thumbBlob: new Blob(),
  width: 100,
  height: 100,
  type: 'image/png',
  size: 6,
};

function open(id: string) {
  store().addPhotos([
    {
      id,
      name: `${id}.png`,
      source: asset,
      steps: [],
      groups: {},
      selection: { kind: 'output' as const },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('a photo that combines another whose run fails', () => {
  it('runs again, once', async () => {
    open('b');
    store().edit('b', (photo) =>
      insertStep(photo, { toolId: 'layer:denoise', index: 0, others: [] }),
    );
    open('a');
    store().edit('a', (photo) =>
      insertStep(photo, { toolId: 'layer:image', index: 0, others: ['b'] }),
    );
    expect(stepRefs(store().photos.a.steps)).toEqual(['b']);
    schedulePipeline('a');
    await settled();
    expect(new Set(runs.asked)).toEqual(new Set(['a', 'b']));
    // a waits on b's new result; b's run fails.
    runs.asked.length = 0;
    runs.failB?.(new Error('The device was lost.'));
    for (let i = 0; i < 5; i++) await settled();
    // a again, once: not b again for it.
    expect(runs.asked).toEqual(['a']);
    expect(store().results.b?.failed).toBe('The device was lost.');
  });
});
