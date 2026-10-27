import { insertStep } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

/*
 * Photos that combine others whose runs fail every time run again for
 * those failures, but never set them running again in turn: a run that
 * failed for a photo's steps as they are is done until they change, and
 * one in progress is not asked for again. Else two of them failing, or a
 * photo read both directly and through another, run for ever.
 */

const runs = vi.hoisted(() => ({
  asked: [] as string[],
  /** Photos whose runs fail every time. */
  failing: new Set<string>(),
}));

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    renderEngine: {
      open: async () => {},
      flush: () => {},
      close: () => {},
      // A failing photo's run fails a moment later; the others wait, as a
      // run the worker ended for another photo's new result does.
      run: (photoId: string) => {
        runs.asked.push(photoId);
        return new Promise((_, reject) => {
          if (!runs.failing.has(photoId)) return;
          setTimeout(() => reject(new Error(`${photoId} failed.`)), 5);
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

/** Opens photo `id` with a step, reading `others` (image layers) when given. */
function open(id: string, ...others: string[]) {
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
  if (!others.length) {
    store().edit(id, (photo) =>
      insertStep(photo, { toolId: 'layer:denoise', index: 0, others: [] }),
    );
  }
  for (const other of others) {
    store().edit(id, (photo) =>
      insertStep(photo, { toolId: 'layer:image', index: 0, others: [other] }),
    );
  }
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

/** How many runs each photo was asked for. */
const counts = () => {
  const out: Record<string, number> = {};
  for (const id of runs.asked) out[id] = (out[id] ?? 0) + 1;
  return out;
};

describe('photos that combine others whose runs fail', () => {
  it('run again for each, never setting them running again in turn', async () => {
    runs.asked.length = 0;
    runs.failing = new Set(['b1', 'd1']);
    open('b1');
    open('d1');
    open('a1', 'b1', 'd1');
    schedulePipeline('a1');
    for (let i = 0; i < 10; i++) await settled();
    const ran = counts();
    expect(ran.b1).toBe(1);
    expect(ran.d1).toBe(1);
    expect(ran.a1).toBeLessThanOrEqual(3);
  });

  it('run again once when one is read both directly and through another', async () => {
    runs.asked.length = 0;
    runs.failing = new Set(['b2']);
    open('b2');
    open('a2', 'b2');
    open('c2', 'a2', 'b2');
    schedulePipeline('c2');
    for (let i = 0; i < 10; i++) await settled();
    const ran = counts();
    expect(ran.b2).toBe(1);
    expect(ran.a2).toBeLessThanOrEqual(2);
    expect(ran.c2).toBeLessThanOrEqual(3);
  });

  it('runs a failed photo again once its steps change', async () => {
    runs.asked.length = 0;
    runs.failing = new Set(['b3']);
    open('b3');
    open('a3', 'b3');
    schedulePipeline('a3');
    for (let i = 0; i < 5; i++) await settled();
    expect(counts().b3).toBe(1);
    // b3's steps change, nothing setting it running: a3, run again, sets
    // it running for its new steps.
    usePhotoStore.setState((state) => {
      const b3 = state.photos.b3;
      const edit = insertStep(b3, {
        toolId: 'layer:denoise',
        index: 1,
        others: [],
      });
      if (!edit) throw new Error('A layer is added.');
      return { photos: { ...state.photos, b3: { ...b3, steps: edit.steps } } };
    });
    runs.asked.length = 0;
    schedulePipeline('a3');
    for (let i = 0; i < 5; i++) await settled();
    expect(counts().b3).toBe(1);
  });
});
