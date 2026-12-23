import { addLayer, type Step } from '@photo/doc';
import type { StepJob } from '@photo/engine';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Photos that show each other (E-11): an edit that would make them is not
 * made and the person is told once, by the photo's name; in a loop that is
 * there all the same, the layers that make it are off in what the worker
 * gets, and said to be not drawn.
 */

const engine = vi.hoisted(() => ({ jobs: new Map<string, unknown>() }));
const told = vi.hoisted(() => vi.fn());

vi.mock('@photo/ui/components/toast', () => ({ toast: { add: told } }));
vi.mock('@photo/engine', async (original) => ({
  ...(await original<typeof import('@photo/engine')>()),
  renderEngine: {
    open: async () => {},
    flush: () => {},
    close: () => {},
    run: async (
      photoId: string,
      jobs: StepJob[],
      on: {
        onUndrawn: (failed: unknown[]) => void;
        onOutput: (report: unknown, chain: string) => void;
      },
    ) => {
      engine.jobs.set(photoId, jobs);
      on.onUndrawn([]);
      on.onOutput({ blob: null, width: 1, height: 1, tiles: [] }, photoId);
    },
  },
}));

const { usePhotoStore, notDrawn, notDrawnSaid } = await import(
  '../../src/entities/photo'
);
const store = () => usePhotoStore.getState();

const source = {
  blob: new Blob(['source'], { type: 'image/png' }),
  url: '',
  thumbUrl: '',
  thumbBlob: new Blob(),
  width: 100,
  height: 100,
  type: 'image/png',
  size: 6,
};

const image = (id: string, shows: string): Step => ({
  id,
  toolId: 'layer:image',
  values: { photos: [shows] },
  enabled: true,
});

/** Opens photo `id` with `steps` on it, as a project does. */
const open = (id: string, steps: Step[] = []) =>
  store().addPhotos([
    {
      id,
      name: `${id}.png`,
      source,
      steps,
      groups: {},
      selection: { kind: 'output' as const },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);

/** Places `shows` on `id`, as the Add sheet does. */
const place = (id: string, toolId: string, shows?: string) =>
  store().edit(id, (photo, others) =>
    addLayer(
      photo,
      {
        toolId,
        name: 'Added',
        ...(shows ? { values: { photos: [shows] } } : {}),
      },
      others,
    ),
  );

const enabled = (id: string) =>
  Object.fromEntries(
    (engine.jobs.get(id) as StepJob[]).map((job) => [job.id, job.enabled]),
  );

beforeEach(() => {
  for (const id of store().order) store().removePhoto(id);
  told.mockClear();
  engine.jobs.clear();
});

describe('placing a photo that shows this one', () => {
  const refused = (id: string, shows: string) => {
    const photo = store().photos[id];
    const undo = store().undoStack[id];
    expect(place(id, 'layer:image', shows)).toBeUndefined();
    expect(store().photos[id]).toBe(photo);
    expect(store().undoStack[id]).toBe(undo);
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0].title).toContain(`${shows}.png`);
  };

  it('is not done, and said once by its name', () => {
    open('a', [image('ab', 'b')]);
    open('b');
    refused('b', 'a');
  });

  it('is not done through a third photo, nor of the photo itself', () => {
    open('a', [image('ab', 'b')]);
    open('b', [image('bc', 'c')]);
    open('c');
    refused('c', 'a');
    told.mockClear();
    refused('c', 'c');
  });

  it('leaves it out of what a collage starts with', () => {
    open('a', [image('ab', 'b')]);
    open('b');
    expect(place('b', 'layer:collage')).toBeDefined();
    const collage = store().photos.b.steps.find(
      (step) => step.toolId === 'layer:collage',
    );
    expect(collage?.values.photos).toEqual([]);
    expect(told).not.toHaveBeenCalled();
  });

  it('is let through again by redo, and other edits in the loop go on', () => {
    open('a');
    open('b');
    place('a', 'layer:image', 'b');
    store().undo('a');
    place('b', 'layer:image', 'a');
    expect(store().redo('a')).toBeTruthy();
    expect(place('a', 'layer:adjust')).toBeDefined();
    expect(told).not.toHaveBeenCalled();
  });
});

describe('a loop that is there', () => {
  it('is not drawn in any of its photos, which say so, till it is broken', async () => {
    open('a', [image('ab', 'b'), image('ad', 'd')]);
    open('b', [image('ba', 'a')]);
    open('d');
    await store().computePhoto('a');
    await store().computePhoto('b');
    expect(enabled('a')).toEqual({ ab: false, ad: true });
    expect(enabled('b')).toEqual({ ba: false });
    for (const id of ['a', 'b']) {
      const own = notDrawn(id).filter((each) => each.photoId === id);
      expect(own.map((each) => each.why)).toEqual([
        expect.stringContaining('goes round in a circle'),
      ]);
      expect(notDrawnSaid(own)?.note).toContain('goes round in a circle');
    }
    store().edit('a', (photo) => ({
      label: 'Remove',
      steps: photo.steps.filter((step) => step.id !== 'ab'),
      selection: { kind: 'output' },
      result: true,
    }));
    await store().computePhoto('b');
    expect(enabled('b')).toEqual({ ba: true });
    expect(notDrawn('b')).toEqual([]);
  });
});
