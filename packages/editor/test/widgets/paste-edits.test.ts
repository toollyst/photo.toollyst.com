import {
  insertStep,
  type PhotoDocument,
  readDocument,
  type SyncPart,
} from '@photo/doc';
import type { FileStore, Platform, Settings } from '@photo/platform';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * One photo's edits put on many, open and only kept, and all of it taken
 * back. The photo's pixels and the render worker are stood in for; the
 * store, the works' files (in memory) and the sync are the app's.
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const blank = (id: string, name: string) => ({
  id,
  name,
  source: {
    blob: new Blob(['pixels'], { type: 'image/png' }),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 10,
    height: 10,
    type: 'image/png',
    size: 6,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' as const },
  createdAt: 1,
  updatedAt: 1,
});

vi.mock('../../src/entities/photo/lib/create-photo', () => ({
  createPhoto: async (_blob: Blob, name: string, id = crypto.randomUUID()) => {
    // Opening takes a moment, as the worker's decoding does.
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { photo: blank(id, name) };
  },
  discardPhoto: () => {},
}));

vi.mock('../../src/features/open-photo/model/new-canvas', async (original) => ({
  ...(await original()),
  blankCanvas: async () => new Blob(['canvas'], { type: 'image/png' }),
}));

// No render worker: nothing is drawn anew.
vi.mock('../../src/features/open-photo/model/apart', () => ({
  PhotoApart: { open: async () => null, glance: async () => null },
}));

// The sync listens for the window going away.
Object.assign(globalThis, {
  document: {
    visibilityState: 'visible',
    addEventListener: () => {},
    removeEventListener: () => {},
  },
});

const { registerPlatform } = await import('../../src/shared/platform');
const { usePhotoStore, setPhotoOrigin, addAsset } = await import(
  '../../src/entities/photo'
);
const { startWorkSync, workPending, flushWorks, resetWorkSync } = await import(
  '../../src/features/works/model/sync'
);
const { editWorks } = await import('../../src/features/works/model/settings');
const { forgetWork } = await import('../../src/features/works');
const { editsOf, pasteEdits, useRedrawn } = await import(
  '../../src/widgets/put-on-photos'
);

/** Files in memory, by path. */
function memoryFiles() {
  const files = new Map<string, Blob>();
  const under = (path: string) => (name: string) =>
    name === path || name.startsWith(`${path}/`);
  const store: Partial<FileStore> = {
    read: async (path) => {
      const blob = files.get(path);
      return blob ? new File([blob], path) : null;
    },
    size: async (path) => files.get(path)?.size ?? null,
    write: async (path, data) => {
      files.set(path, typeof data === 'string' ? new Blob([data]) : data);
    },
    remove: async (path) => {
      for (const name of [...files.keys()].filter(under(path))) {
        files.delete(name);
      }
    },
    folders: async (path) => [
      ...new Set(
        [...files.keys()]
          .filter((name) => name.startsWith(`${path}/`))
          .map((name) => name.slice(path.length + 1).split('/'))
          .filter((rest) => rest.length > 1)
          .map((rest) => rest[0]),
      ),
    ],
  };
  return { files, store };
}

const settings: Partial<Settings> = {
  get: () => null,
  set: () => {},
  remove: () => {},
};

const store = () => usePhotoStore.getState();

let made: ReturnType<typeof memoryFiles>;
let stop: () => void;

/** Waits until nothing of the work waits to be written. */
async function saved(id: string) {
  flushWorks();
  await vi.waitFor(
    () => {
      if (workPending(id)) throw new Error('still saving');
    },
    { timeout: 5000, interval: 10 },
  );
}

const keptDocument = async (id: string): Promise<PhotoDocument> =>
  readDocument(
    JSON.parse(
      (await made.files.get(`works/${id}/document.json`)?.text()) ?? 'null',
    ),
  );

const keptRecord = async (id: string) =>
  JSON.parse((await made.files.get(`works/${id}/work.json`)?.text()) ?? 'null');

/** A canvas photo open in the store, its work written. */
async function openCanvas(id: string) {
  store().addPhotos([blank(id, `${id}.png`)]);
  setPhotoOrigin(id, { kind: 'canvas', background: null });
  await saved(id);
}

/** The photo's own Adjust with these values. */
const adjust = (id: string, values: Record<string, unknown>) =>
  store().edit(id, (now, others) =>
    insertStep(now, { toolId: 'layer:adjust', index: 0, others, values }),
  );

/** A work kept in Recent, not open. */
async function closedWork(id: string, values?: Record<string, unknown>) {
  await openCanvas(id);
  if (values) adjust(id, values);
  await saved(id);
  store().removePhoto(id);
  await saved(id);
}

const exposureOf = (document: PhotoDocument | undefined) =>
  document?.steps.find((step) => step.toolId === 'layer:adjust')?.values
    .exposure;

const tablesKept = () =>
  [...made.files.keys()].filter((path) => path.endsWith('lut-1/table'));

const how = (parts: readonly SyncPart[], amount = 100) => ({
  parts,
  amount,
  light: null,
});

async function editsFrom(id: string) {
  const edits = await editsOf(id);
  if (!edits) throw new Error(`No edits of ${id}`);
  return edits;
}

beforeEach(() => {
  made = memoryFiles();
  registerPlatform({
    files: made.store,
    settings,
    photos: {
      forget: async () => {},
      remember: async () => null,
      open: async () => 'missing',
      request: async () => false,
    },
  } as unknown as Platform);
  stop = startWorkSync();
});

afterEach(async () => {
  for (const id of Object.keys(store().photos)) store().removePhoto(id);
  await new Promise((resolve) => setTimeout(resolve, 50));
  stop();
  resetWorkSync();
});

describe('one photo’s edits put on many', () => {
  it('goes on open photos as an edit each and on kept works, and one Undo takes all back', async () => {
    await closedWork('kept', { exposure: 10 });
    await closedWork('bare');
    await openCanvas('from');
    adjust('from', { exposure: 40 });
    await openCanvas('open');
    adjust('open', { exposure: -20 });
    await saved('open');
    const before = await keptRecord('kept');
    const heard: number[] = [];

    const done = await pasteEdits(
      await editsFrom('from'),
      ['open', 'kept', 'bare', 'kept'],
      how(['tone']),
      { onDone: (count) => heard.push(count) },
    );
    expect(done.changed).toEqual(['open', 'kept', 'bare']);
    expect(done.failed).toEqual([]);
    expect(heard).toEqual([1, 2, 3]);
    expect(exposureOf(store().photos.open)).toBe(40);
    expect(store().undoStack.open?.at(-1)?.label).toBe(
      'Paste edits from from.png',
    );
    expect(exposureOf(await keptDocument('kept'))).toBe(40);
    expect(exposureOf(await keptDocument('bare'))).toBe(40);
    await done.drawn;
    expect(useRedrawn.getState().ids.size).toBe(0);

    expect(await done.undo()).toEqual({
      back: 3,
      kept: 0,
      stay: [],
    });
    expect(exposureOf(store().photos.open)).toBe(-20);
    expect(exposureOf(await keptDocument('kept'))).toBe(10);
    expect((await keptDocument('bare')).steps).toEqual([]);
    expect((await keptRecord('kept')).updatedAt).toBe(before.updatedAt);
  });

  it('leaves alone what was changed since when it is taken back', async () => {
    await closedWork('kept');
    await openCanvas('from');
    adjust('from', { exposure: 40 });
    await openCanvas('open');
    const done = await pasteEdits(
      await editsFrom('from'),
      ['open', 'kept'],
      how(['tone']),
    );
    store().edit('open', (now, others) =>
      insertStep(now, { toolId: 'layer:grain', index: 0, others }),
    );
    await editWorks(['kept'], (now) =>
      insertStep(now, { toolId: 'layer:grain', index: 0, others: [] }),
    );
    expect(await done.undo()).toEqual({
      back: 0,
      kept: 2,
      stay: ['open', 'kept'],
    });
    expect(exposureOf(store().photos.open)).toBe(40);
    expect(exposureOf(await keptDocument('kept'))).toBe(40);
  });

  it('stopped, those done stay and the others are as they were', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `many-${i}`);
    for (const id of ids) await closedWork(id);
    await openCanvas('from');
    adjust('from', { exposure: 40 });
    const stop = new AbortController();
    const done = await pasteEdits(await editsFrom('from'), ids, how(['tone']), {
      signal: stop.signal,
      onDone: () => stop.abort(),
    });
    expect(done.changed.length).toBeGreaterThan(0);
    expect(done.changed.length).toBeLessThan(ids.length);
    for (const id of ids) {
      expect(exposureOf(await keptDocument(id)), id).toBe(
        done.changed.includes(id) ? 40 : undefined,
      );
    }
  });

  it('goes as far as it is told: not at all, or twice', async () => {
    await closedWork('none');
    await closedWork('twice');
    await openCanvas('from');
    adjust('from', { exposure: 20 });
    const edits = await editsFrom('from');
    expect(
      (await pasteEdits(edits, ['none'], how(['tone'], 0))).changed,
    ).toEqual([]);
    await pasteEdits(edits, ['twice'], how(['tone'], 200));
    expect(exposureOf(await keptDocument('twice'))).toBe(40);
  });

  it('is what was copied, whatever became of the photo, its LUT with it', async () => {
    await closedWork('kept');
    await openCanvas('from');
    addAsset(new Blob(['float32 table']), 'lut-1');
    store().edit('from', (now, others) =>
      insertStep(now, {
        toolId: 'layer:lut',
        index: 0,
        others,
        values: { lut: { name: 'Film.cube', asset: 'lut-1' } },
      }),
    );
    await saved('from');
    const edits = await editsFrom('from');
    expect(edits.parts).toEqual(['color']);
    store().undo('from');
    await pasteEdits(edits, ['kept'], how(['color']));
    expect((await keptDocument('kept')).steps.map((s) => s.toolId)).toEqual([
      'layer:lut',
    ]);
    expect((await keptRecord('kept')).assets).toEqual(['lut-1']);
    // One table for both, gone with the last work drawn with it.
    expect(tablesKept()).toEqual(['library/tables/lut-1/table']);
    store().removePhoto('from');
    await saved('from');
    await forgetWork('from');
    expect(tablesKept()).toEqual(['library/tables/lut-1/table']);
    await forgetWork('kept');
    expect([...made.files.keys()].filter((f) => f.includes('lut-1'))).toEqual(
      [],
    );
  });

  it('says which can’t be read', async () => {
    await openCanvas('from');
    adjust('from', { exposure: 20 });
    const done = await pasteEdits(
      await editsFrom('from'),
      ['nowhere'],
      how(['tone']),
    );
    expect(done).toMatchObject({ changed: [], failed: ['nowhere'] });
  });
});
