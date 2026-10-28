import { insertStep } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

/*
 * A photo whose run failed because a photo it reads failed says which
 * photo, by its name (shortened in the middle when long), and why; any
 * other failure as the engine says it, in a person's words when it is
 * for an agent. A run a photo it reads changed under, before that photo's
 * new run was asked for, is no failure: it runs again.
 */

const runs = vi.hoisted(() => ({
  /** How each photo's run fails. */
  fails: new Map<string, () => Error>(),
  /** How each photo's next runs end, in turn, before `fails`: made, or failed. */
  ends: new Map<string, ('made' | (() => Error))[]>(),
  /** How each bake ends, in turn. */
  bakes: [] as ('made' | (() => Error))[],
}));

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    renderEngine: {
      open: async () => {},
      flush: () => {},
      close: () => {},
      run: async (
        photoId: string,
        _: unknown,
        handlers: { onOutput: (report: unknown) => void },
      ) => {
        const end = runs.ends.get(photoId)?.shift();
        if (end === 'made') {
          handlers.onOutput({
            blob: null,
            width: 4,
            height: 3,
            thumb: null,
            tiles: [],
          });
          return 'done';
        }
        throw end?.() ?? runs.fails.get(photoId)?.() ?? new Error('Not asked.');
      },
      bake: async () => {
        const end = runs.bakes.shift();
        if (end === 'made') return null;
        throw end?.() ?? new Error('Not asked.');
      },
    },
  };
});

const { CHANGED_MEANWHILE, ReadFailed } = await import('@photo/engine');
const { photoPorts } = await import('../../src/entities/photo/lib/ports');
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

const changed = () => new Error(CHANGED_MEANWHILE);
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('a run a photo it reads changed under', () => {
  it('is no failure: it runs again and is made, saying nothing', async () => {
    open('again', 'again.png');
    runs.ends.set('again', [changed, 'made']);
    schedulePipeline('again');
    await vi.waitFor(() => {
      if (store().results.again?.output === undefined) {
        throw new Error('Not made yet.');
      }
    });
    expect(store().results.again?.note).toBeUndefined();
    expect(store().computing.again).toBe(false);
    expect(runs.ends.get('again')).toEqual([]);
  });

  it('says so in a person’s words the second time for the same layers', async () => {
    open('twice', 'twice.png');
    runs.ends.set('twice', [changed, changed]);
    schedulePipeline('twice');
    expect(await noteOf('twice')).toBe(
      'A photo it shows changed while it was being made. Try again.',
    );
    await settled();
    expect(runs.ends.get('twice')).toEqual([]);
  });

  it('says so in a person’s words for a photo it reads too', async () => {
    open('read2', 'read.png');
    open('reader2', 'reader.png');
    runs.fails.set(
      'reader2',
      () =>
        new ReadFailed(
          { photoId: 'read2', why: CHANGED_MEANWHILE },
          `A photo this reads failed: ${CHANGED_MEANWHILE}`,
        ),
    );
    schedulePipeline('reader2');
    expect(await noteOf('reader2')).toBe(
      '“read.png” couldn’t be made: A photo it shows changed while it was being made. Try again.',
    );
  });
});

describe('what the window asks of a photo for an edit (its ports)', () => {
  it('asks once more, once it is computed again, when a photo it reads changed meanwhile', async () => {
    open('baked', 'baked.png');
    runs.ends.set('baked', ['made', 'made']);
    runs.bakes = [changed, 'made'];
    await expect(photoPorts('baked').bake({} as never)).resolves.toBeNull();
    expect(runs.bakes).toEqual([]);
  });

  it('fails as the engine says the second time', async () => {
    open('baked2', 'baked2.png');
    runs.ends.set('baked2', ['made', 'made']);
    runs.bakes = [changed, changed];
    await expect(photoPorts('baked2').bake({} as never)).rejects.toThrow(
      CHANGED_MEANWHILE,
    );
  });
});
