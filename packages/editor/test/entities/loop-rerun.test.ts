import { insertStep } from '@photo/doc';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * A photo's own edit runs again the photos that show it, those that set it
 * running meanwhile too: what they came through is of their cause, not of
 * the edit. Else a loop closed while the other photo calculates leaves the
 * other as it was made before the loop.
 */

const runs = vi.hoisted(() => ({
  asked: [] as string[],
  /** Ends the photo's newest run. */
  end: new Map<string, () => void>(),
}));

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    renderEngine: {
      open: async () => {},
      flush: () => {},
      close: () => {},
      run: (photoId: string) => {
        runs.asked.push(photoId);
        // A newer run ends the older as the worker does.
        runs.end.get(photoId)?.();
        return new Promise((resolve) => {
          runs.end.set(photoId, () => resolve('done'));
        });
      },
    },
  };
});

const { usePhotoStore } = await import('../../src/entities/photo');
const { cancelPipeline, schedulePipeline } = await import(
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

/** Opens photos each showing the ones given, loops and all, as a project's or a redo's do. */
function open(shows: Record<string, string[]>) {
  for (const id of Object.keys(shows)) cancelPipeline(id);
  store().addPhotos(
    Object.entries(shows).map(([id, others]) => ({
      id,
      name: `${id}.png`,
      source: asset,
      steps: others.flatMap(
        (other) =>
          insertStep(
            { steps: [], groups: {}, selection: { kind: 'output' } },
            { toolId: 'layer:image', index: 0, others: [other] },
          )?.steps ?? [],
      ),
      groups: {},
      selection: { kind: 'output' as const },
      createdAt: 0,
      updatedAt: 0,
    })),
  );
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

/** Ends the photo's run in progress. */
async function end(photoId: string) {
  const done = runs.end.get(photoId);
  runs.end.delete(photoId);
  done?.();
  await settled();
}

/** Ends runs in turn till none is left; the photos run meanwhile. */
async function finish() {
  const from = runs.asked.length;
  for (let i = 0; i < 100 && runs.end.size; i++) {
    await end([...runs.end.keys()][0]);
  }
  expect(runs.end.size).toBe(0);
  return runs.asked.slice(from);
}

describe('photos that show each other', () => {
  beforeEach(() => {
    runs.asked.length = 0;
    runs.end.clear();
  });

  it('run again for an edit that waits while the other’s run ends', async () => {
    open({ a: ['b'], b: ['a'] });
    schedulePipeline('b');
    await settled();
    schedulePipeline('a', { delay: 50 });
    // b's run asks a's again in the edit's place.
    await end('b');
    expect(await finish()).toEqual(['b']);
  });

  it('run again for an edit that runs while the other’s run ends', async () => {
    open({ a: ['b'], b: ['a'] });
    schedulePipeline('b');
    await settled();
    schedulePipeline('a');
    await settled();
    await end('b');
    expect(await finish()).toEqual(['b']);
  });

  it('settle, however many show each other', async () => {
    const ids = ['a', 'b', 'c', 'd'];
    open(
      Object.fromEntries(ids.map((id) => [id, ids.filter((o) => o !== id)])),
    );
    for (const id of ids) schedulePipeline(id);
    await settled();
    await finish();
    expect(ids.some((id) => store().computing[id])).toBe(false);
  });
});
