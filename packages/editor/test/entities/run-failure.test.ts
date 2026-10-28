import { insertStep } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

/*
 * A photo whose run failed because a photo it reads failed says which
 * photo, by its name (shortened in the middle when long), and why; any
 * other failure as the engine says it.
 */

const runs = vi.hoisted(() => ({
  /** How each photo's run fails. */
  fails: new Map<string, () => Error>(),
}));

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    renderEngine: {
      open: async () => {},
      flush: () => {},
      close: () => {},
      run: async (photoId: string) => {
        throw runs.fails.get(photoId)?.() ?? new Error('Not asked.');
      },
    },
  };
});

const { ReadFailed } = await import('@photo/engine');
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

/** Opens photo `id`, named `name`, with a layer. */
function open(id: string, name: string) {
  store().addPhotos([
    {
      id,
      name,
      source: asset,
      steps: [],
      groups: {},
      selection: { kind: 'output' as const },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
  store().edit(id, (photo) =>
    insertStep(photo, { toolId: 'layer:denoise', index: 0, others: [] }),
  );
}

const noteOf = (id: string) =>
  vi.waitFor(() => {
    const note = store().results[id]?.note;
    if (!note) throw new Error('No note yet.');
    return note;
  });

const LONG = `${'a very long name of a photo '.repeat(6)}.png`;

describe('a run that failed', () => {
  it('names the photo it reads that failed, and why', async () => {
    open('read', LONG);
    open('reader', 'reader.png');
    runs.fails.set(
      'reader',
      () =>
        new ReadFailed(
          { photoId: 'read', why: 'This file could not be read.' },
          'A photo this reads failed: This file could not be read.',
        ),
    );
    schedulePipeline('reader');
    const note = await noteOf('reader');
    expect(note).toMatch(
      /^“a very long name.*….*\.png” couldn’t be made: This file could not be read\.$/,
    );
    expect(note.length).toBeLessThan(LONG.length);
  });

  it('says why as the engine does for any other failure', async () => {
    open('alone', 'alone.png');
    runs.fails.set('alone', () => new Error('The layer failed.'));
    schedulePipeline('alone');
    expect(await noteOf('alone')).toBe('The layer failed.');
  });
});
