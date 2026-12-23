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
  ends: new Map<string, ('made' | 'held' | (() => Error))[]>(),
  /** How each bake ends, in turn. */
  bakes: [] as ('made' | (() => Error))[],
  /** A run that ends when the test says (`'held'` in `ends`): how. */
  held: null as null | ((error: Error) => void),
  /** The options each photo's runs were asked with, in turn. */
  options: new Map<string, unknown[]>(),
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
        options: unknown,
      ) => {
        runs.options.set(photoId, [
          ...(runs.options.get(photoId) ?? []),
          options,
        ]);
        const end = runs.ends.get(photoId)?.shift();
        if (end === 'held') {
          return new Promise((_, reject) => {
            runs.held = reject;
          });
        }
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
    const note = store().results[id]?.failed;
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
/** A photo `photoId` reads changed while its own run worked it out. */
const readChanged = (photoId: string) => () =>
  new ReadFailed(
    { photoId, why: CHANGED_MEANWHILE },
    `A photo this reads failed: ${CHANGED_MEANWHILE}`,
  );

/** The notes photo `id` shows from now on, each time its results change. */
function notesOf(id: string) {
  const notes: (string | undefined)[] = [];
  let was = store().results[id];
  const stop = usePhotoStore.subscribe((state) => {
    const now = state.results[id];
    if (now === was) return;
    was = now;
    notes.push(now?.failed);
  });
  return { notes, stop };
}

const made = (id: string) =>
  vi.waitFor(() => {
    if (store().results[id]?.output === undefined) {
      throw new Error('Not made yet.');
    }
  });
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
    expect(store().results.again?.failed).toBeUndefined();
    expect(store().computing.again).toBe(false);
    expect(runs.ends.get('again')).toEqual([]);
  });

  it('says so in a person’s words the second time for the same layers', async () => {
    open('twice', 'twice.png');
    runs.ends.set('twice', [changed, changed]);
    schedulePipeline('twice');
    expect(await noteOf('twice')).toBe(
      'A photo it shows changed while it was being made; it will be made again.',
    );
    await settled();
    expect(runs.ends.get('twice')).toEqual([]);
  });

  it('says so in a person’s words for a photo it reads too', async () => {
    open('read2', 'read.png');
    open('reader2', 'reader.png');
    // Twice: the first time it runs again, saying nothing.
    runs.fails.set('reader2', readChanged('read2'));
    schedulePipeline('reader2');
    expect(await noteOf('reader2')).toBe(
      '“read.png” couldn’t be made: A photo it shows changed while it was being made; it will be made again.',
    );
  });
});

describe('a run a photo it reads changed under, again', () => {
  it('runs again saying nothing for each change from outside, once it said so', async () => {
    open('drag', 'drag.png');
    runs.ends.set('drag', [changed, changed]);
    schedulePipeline('drag');
    await noteOf('drag');
    // The photo it reads changes again (a drag): its run asked again.
    runs.ends.set('drag', [changed, 'made']);
    const { notes, stop } = notesOf('drag');
    schedulePipeline('drag');
    await made('drag');
    stop();
    expect(notes).toEqual([undefined]);
  });

  it('runs again saying nothing when a photo it reads failed for that', async () => {
    open('read3', 'read3.png');
    open('reader3', 'reader3.png');
    runs.ends.set('reader3', [readChanged('read3'), 'made']);
    schedulePipeline('reader3');
    await made('reader3');
    expect(store().results.reader3?.failed).toBeUndefined();
  });

  it('leaves a run an edit already asked for as it was asked', async () => {
    open('edited', 'edited.png');
    runs.ends.set('edited', ['held', 'made']);
    runs.options.delete('edited');
    schedulePipeline('edited');
    await vi.waitFor(() => {
      if (!runs.held) throw new Error('Not running yet.');
    });
    // An edit in a row (a slider) asks for the next run meanwhile.
    schedulePipeline('edited', { delay: 16, settle: 250 });
    runs.held?.(changed());
    runs.held = null;
    await made('edited');
    expect(runs.options.get('edited')?.at(-1)).toEqual({ settle: 250 });
  });

  it('names no photo that closed since, in a person’s words', async () => {
    open('closed-reader', 'closed-reader.png');
    runs.fails.set(
      'closed-reader',
      () =>
        new ReadFailed(
          { photoId: 'gone', why: 'This file could not be read.' },
          'A photo this reads failed: This file could not be read.',
        ),
    );
    schedulePipeline('closed-reader');
    expect(await noteOf('closed-reader')).toBe(
      'A photo it shows couldn’t be made: This file could not be read.',
    );
  });
});

/** A bake of no layers: what matters is how the worker answers. */
const NOTHING_DRAWN = { under: [], draw: [], clear: true };

describe('what the window asks of a photo for an edit (its ports)', () => {
  it('asks once more, once it is computed again, when a photo it reads changed meanwhile', async () => {
    open('baked', 'baked.png');
    runs.ends.set('baked', ['made', 'made']);
    runs.bakes = [changed, 'made'];
    await expect(photoPorts('baked').bake(NOTHING_DRAWN)).resolves.toBeNull();
    expect(runs.bakes).toEqual([]);
  });

  it('fails as the engine says the second time', async () => {
    open('baked2', 'baked2.png');
    runs.ends.set('baked2', ['made', 'made']);
    runs.bakes = [changed, changed];
    await expect(photoPorts('baked2').bake(NOTHING_DRAWN)).rejects.toThrow(
      CHANGED_MEANWHILE,
    );
  });
});
