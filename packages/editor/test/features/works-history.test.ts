import {
  editStepProps,
  type History,
  type HistoryEntry,
  insertStep,
} from '@photo/doc';
import type { FileStore, Platform, Settings } from '@photo/platform';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * What was done to a photo, kept with its work (S-38): opened again, its
 * history goes on as if it had never closed. The photo's pixels and the
 * render worker are stood in for; the rest is the app's.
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

// The sync listens for the window going away.
Object.assign(globalThis, {
  document: {
    visibilityState: 'visible',
    documentElement: { lang: 'en' },
    addEventListener: () => {},
    removeEventListener: () => {},
  },
});

const { registerPlatform } = await import('../../src/shared/platform');
const {
  usePhotoStore,
  setPhotoOrigin,
  setAssetOrigin,
  addAsset,
  assetBlob,
  historyOf,
  noteDrawnWith,
  drawnWith,
  editedSinceOpen,
} = await import('../../src/entities/photo');
const { startWorkSync, workPending, flushWorks, resetWorkSync } = await import(
  '../../src/features/works/model/sync'
);
const { clearHistory } = await import('../../src/features/works/model/history');
const { clearHistories, historiesSize } = await import(
  '../../src/features/works/model/histories'
);
const { virtualCopy } = await import('../../src/features/works/model/library');
const { editWorks } = await import('../../src/features/works/model/settings');
const { openWork } = await import(
  '../../src/features/open-photo/model/open-work'
);
const { toast } = await import('@photo/ui/components/toast');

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

let works = 'on';
const settings: Partial<Settings> = {
  get: (key) => (key === 'toollyst:works' ? works : null),
  set: () => {},
  remove: () => {},
};
const store = () => usePhotoStore.getState();
let made: ReturnType<typeof memoryFiles>;
let found: Map<string, File>;
let stop: () => void;

async function saved(id: string) {
  flushWorks();
  await vi.waitFor(
    () => {
      if (workPending(id)) throw new Error('still saving');
    },
    { timeout: 5000, interval: 10 },
  );
}

const record = async (id: string) =>
  JSON.parse((await made.files.get(`works/${id}/work.json`)?.text()) ?? 'null');
const filesOf = (id: string, folder: string) =>
  [...made.files.keys()].filter((name) =>
    name.startsWith(`works/${id}/${folder}/`),
  );

async function openCanvas(id: string) {
  store().addPhotos([blank(id, `${id}.png`)]);
  setPhotoOrigin(id, { kind: 'canvas', background: null });
  await saved(id);
}
async function reopened(id: string) {
  store().removePhoto(id);
  await saved(id);
  expect(await openWork(id)).toEqual({ opened: id });
}

const history = (id: string): History<HistoryEntry> => historyOf(store(), id);
/** As it reads from a file: nothing there is undefined. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const add = (id: string, toolId = 'layer:adjust', values = {}) =>
  store().edit(id, (now, others) =>
    insertStep(now, { toolId, index: 99, values, others }),
  ) as string;
let step = '';
const expose = (id: string, exposure: number) =>
  store().editStepProp(id, step, 'layer.exposure', exposure, {
    separate: true,
  });
/** A layer of pixels the app made. */
const paint = (id: string, asset: string) => add(id, 'layer:bitmap', { asset });

beforeEach(() => {
  works = 'on';
  made = memoryFiles();
  found = new Map();
  registerPlatform({
    files: made.store,
    settings,
    photos: {
      forget: async () => {},
      remember: async (file: File) =>
        [...found].find(([, each]) => each === file)?.[0] ?? null,
      open: async (ref: string) => found.get(ref) ?? 'missing',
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
  vi.restoreAllMocks();
});

describe('a photo opened again', () => {
  it('has all that was done to it, where it was left, what was left beside it too', async () => {
    await openCanvas('h1');
    step = add('h1');
    for (let n = 1; n < 30; n++) expose('h1', n);
    for (let n = 0; n < 5; n++) store().undo('h1');
    expose('h1', 70);
    for (let n = 30; n < 100; n++) expose('h1', n);
    for (let n = 0; n < 40; n++) store().undo('h1');
    const before = plain(history('h1'));
    expect(before.left).toHaveLength(1);
    await reopened('h1');
    expect(history('h1')).toEqual(before);
    expect(editedSinceOpen('h1')).toBe(false);
    const exposure = () => store().photos.h1?.steps[0].values.exposure;
    const now = exposure();
    store().redo('h1');
    expect(exposure()).toBe((now as number) + 1);
    store().undo('h1');
    store().undo('h1');
    expect(exposure()).toBe((now as number) - 1);
    store().bringBack('h1', history('h1').left[0].id);
    expect(exposure()).toBe(29);
    expect(editedSinceOpen('h1')).toBe(true);
    // And goes on being kept from there.
    const then = plain(history('h1'));
    await reopened('h1');
    expect(history('h1')).toEqual(then);
  });

  it('adds to what is kept only what is new', async () => {
    await openCanvas('h2');
    step = add('h2');
    for (let n = 1; n < 50; n++) expose('h2', n);
    await saved('h2');
    const [file] = filesOf('h2', 'history');
    const before = (await made.files.get(file)?.text()) ?? '';
    expose('h2', 90);
    await saved('h2');
    const after = (await made.files.get(file)?.text()) ?? '';
    expect(filesOf('h2', 'history')).toEqual([file]);
    expect(after.startsWith(before)).toBe(true);
    expect(after.length - before.length).toBeLessThan(1500);
    // Closed and opened, it goes on in the same file.
    await reopened('h2');
    expose('h2', 91);
    await saved('h2');
    expect(filesOf('h2', 'history')).toEqual([file]);
  });

  it('that was written without its last edit has that as one more', async () => {
    await openCanvas('h3');
    step = add('h3');
    expose('h3', 10);
    await saved('h3');
    const [file] = filesOf('h3', 'history');
    const log = made.files.get(file) as Blob;
    expose('h3', 20);
    await saved('h3');
    // The app went after the settings were written, before the rest.
    made.files.set(file, log);
    await reopened('h3');
    expect(history('h3').undo).toHaveLength(3);
    store().undo('h3');
    expect(store().photos.h3?.steps[0].values.exposure).toBe(10);
  });

  it('opens without a history that can’t be read, and begins one', async () => {
    await openCanvas('h4');
    step = add('h4');
    store().removePhoto('h4');
    await saved('h4');
    const [file] = filesOf('h4', 'history');
    made.files.set(file, new Blob(['nonsense']));
    await openWork('h4');
    expect(store().photos.h4?.steps).toHaveLength(1);
    expect(history('h4').undo).toHaveLength(0);
    expose('h4', 5);
    await reopened('h4');
    expect(history('h4').undo).toHaveLength(1);
    expect(filesOf('h4', 'history')).not.toContain(file);
  });
});

describe('what only the history draws', () => {
  it('stays with the work, and is read once it is gone back to', async () => {
    await openCanvas('p1');
    addAsset(new Blob(['baked'], { type: 'image/png' }), 'baked-1');
    paint('p1', 'baked-1');
    store().removeStep('p1', 0);
    await reopened('p1');
    expect(filesOf('p1', 'assets')).toEqual(['works/p1/assets/baked-1']);
    expect((await record('p1')).history.past.assets).toEqual(['baked-1']);
    expect(assetBlob('baked-1')).toBeNull();
    store().undo('p1');
    await vi.waitFor(() => expect(assetBlob('baked-1')).not.toBeNull());
    expect(await assetBlob('baked-1')?.text()).toBe('baked');
    await saved('p1');
    expect((await record('p1')).history.past.assets).toEqual([]);
  });

  it('of a file of the person’s is that file, and nothing is asked when it is gone', async () => {
    const file = new File(['logo'], 'logo.png', { type: 'image/png' });
    found.set('ref-logo', file);
    await openCanvas('p2');
    addAsset(file, 'logo-1');
    setAssetOrigin('logo-1', { file, part: { kind: 'whole' } });
    paint('p2', 'logo-1');
    store().removeStep('p2', 0);
    await saved('p2');
    expect(filesOf('p2', 'assets')).toEqual([]);
    expect((await record('p2')).linked['logo-1'].ref).toBe('ref-logo');
    found.clear();
    await reopened('p2');
    store().undo('p2');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(store().photos.p2?.steps).toHaveLength(1);
    expect(assetBlob('logo-1')).toBeNull();
    await saved('p2');
    // Found again another time, it is there.
    expect((await record('p2')).linked['logo-1'].ref).toBe('ref-logo');
  });

  it('goes, the oldest edits with it, when the device has no more room', async () => {
    await openCanvas('p3');
    addAsset(new Blob(['old'], { type: 'image/png' }), 'old-1');
    paint('p3', 'old-1');
    store().removeStep('p3', 0);
    step = add('p3');
    expose('p3', 5);
    await saved('p3');
    let full = 'NotReadableError';
    const write = made.store.write as NonNullable<FileStore['write']>;
    made.store.write = async (path, data) => {
      if (
        path.includes('/assets/') &&
        made.files.has('works/p3/assets/old-1')
      ) {
        throw Object.assign(new Error('no room'), { name: full });
      }
      return write(path, data);
    };
    addAsset(new Blob(['new'], { type: 'image/png' }), 'new-1');
    const said = vi.spyOn(toast, 'add');
    paint('p3', 'new-1');
    // Anything else that goes wrong lets nothing go.
    flushWorks();
    await vi.waitFor(() =>
      expect(said.mock.calls.at(-1)?.[0].title).toBe('Couldn’t save your work'),
    );
    expect(filesOf('p3', 'assets')).toEqual(['works/p3/assets/old-1']);
    said.mockClear();
    full = 'QuotaExceededError';
    store().renamePhoto('p3', 'again.png');
    await saved('p3');
    expect(filesOf('p3', 'assets')).toEqual(['works/p3/assets/new-1']);
    expect(said.mock.calls.map(([{ title }]) => title)).toEqual([
      'The oldest edits left the history',
    ]);
    // Those since are there.
    expect(history('p3').undo).toHaveLength(3);
    expect(history('p3').cut).toBe(true);
    await reopened('p3');
    expect(history('p3').undo).toHaveLength(3);
    expect(history('p3').cut).toBe(true);
  });

  it('is known by what models had answered for each of its documents', async () => {
    await openCanvas('p4');
    step = add('p4');
    expose('p4', 5);
    const [first, second] = history('p4').undo;
    noteDrawnWith(first.after, [[step, 'subject-a-1']]);
    noteDrawnWith(second.after, [[step, 'subject-a-2']]);
    await reopened('p4');
    expect((await record('p4')).history.past.answers).toEqual([
      'subject-a-1',
      'subject-a-2',
    ]);
    const { undo } = history('p4');
    expect(undo.map(({ after }) => drawnWith(after))).toEqual([
      [[step, 'subject-a-1']],
      [[step, 'subject-a-2']],
    ]);
  });
});

describe('a work edited while it is closed', () => {
  const brighter = (id: string) =>
    editWorks([id], (document) =>
      editStepProps(document, step, [['layer.exposure', 80]]),
    );

  it('has that as one more edit, to be undone', async () => {
    await openCanvas('c1');
    step = add('c1');
    expose('c1', 5);
    store().undo('c1');
    store().redo('c1');
    store().removePhoto('c1');
    await saved('c1');
    await brighter('c1');
    await openWork('c1');
    expect(history('c1').undo).toHaveLength(3);
    expect(store().photos.c1?.steps[0].values.exposure).toBe(80);
    store().undo('c1');
    expect(store().photos.c1?.steps[0].values.exposure).toBe(5);
    store().undo('c1');
    store().undo('c1');
    expect(store().photos.c1?.steps).toHaveLength(0);
  });

  it('that had none begins one', async () => {
    await openCanvas('c2');
    store().removePhoto('c2');
    await saved('c2');
    await editWorks(['c2'], (document) =>
      insertStep(document, { toolId: 'layer:adjust', index: 0, others: [] }),
    );
    await openWork('c2');
    expect(history('c2').undo).toHaveLength(1);
    store().undo('c2');
    expect(store().photos.c2?.steps).toHaveLength(0);
  });
});

describe('a history let go of', () => {
  /** What the notice does: its Undo, or it goes. */
  const notice = () => {
    const add = vi.spyOn(toast, 'add');
    vi.spyOn(toast, 'close').mockImplementation(() => {});
    return () => {
      const [options] = add.mock.calls.at(-1) ?? [];
      return {
        undo: () => options?.actionProps?.onClick?.({} as never),
        go: () => options?.onClose?.(),
      };
    };
  };
  const painted = async (id: string) => {
    await openCanvas(id);
    addAsset(new Blob(['baked'], { type: 'image/png' }), `${id}-baked`);
    paint(id, `${id}-baked`);
    store().removeStep(id, 0);
    step = add(id);
    await saved(id);
    expect(filesOf(id, 'assets')).toHaveLength(1);
  };

  it('takes its pixels off the device, and the photo stays', async () => {
    const said = notice();
    await painted('g1');
    clearHistory('g1');
    expect(history('g1').undo).toHaveLength(0);
    await saved('g1');
    // As long as it may come back, it is there.
    expect(filesOf('g1', 'assets')).toHaveLength(1);
    said().go();
    await saved('g1');
    expect(filesOf('g1', 'assets')).toEqual([]);
    expect(filesOf('g1', 'history')).toEqual([]);
    expect(assetBlob('g1-baked')).toBeNull();
    expect(store().photos.g1?.steps).toHaveLength(1);
    await reopened('g1');
    expect(history('g1')).toMatchObject({ undo: [], redo: [], cut: true });
  });

  it('comes back under what was done since', async () => {
    const said = notice();
    await painted('g2');
    clearHistory('g2');
    expose('g2', 9);
    said().undo();
    expect(history('g2').undo).toHaveLength(4);
    expect(history('g2').cut).toBe(false);
    await reopened('g2');
    expect(history('g2').undo).toHaveLength(4);
    for (let n = 0; n < 3; n++) store().undo('g2');
    await vi.waitFor(() => expect(assetBlob('g2-baked')).not.toBeNull());
  });

  it('stays gone when the photo closes', async () => {
    notice();
    await painted('g3');
    clearHistory('g3');
    await reopened('g3');
    expect(history('g3').undo).toHaveLength(0);
    expect(filesOf('g3', 'assets')).toEqual([]);
  });

  it('is every work’s, open or not, when asked for all', async () => {
    await painted('g4');
    store().removePhoto('g4');
    await painted('g5');
    await saved('g4');
    made.store.size = async (path) => made.files.get(path)?.size ?? null;
    expect(await historiesSize()).toBeGreaterThan(500);
    await clearHistories();
    await saved('g5');
    expect(await historiesSize()).toBe(0);
    for (const id of ['g4', 'g5']) {
      expect(filesOf(id, 'assets')).toEqual([]);
      expect(filesOf(id, 'history')).toEqual([]);
    }
    await openWork('g4');
    expect(store().photos.g4?.steps).toHaveLength(1);
    expect(history('g4')).toMatchObject({ undo: [], cut: true });
  });
});

describe('a history stays the photo’s own', () => {
  it('not a copy’s of it', async () => {
    await openCanvas('o1');
    addAsset(new Blob(['baked'], { type: 'image/png' }), 'o1-baked');
    paint('o1', 'o1-baked');
    store().removeStep('o1', 0);
    store().removePhoto('o1');
    await saved('o1');
    const copy = await virtualCopy('o1');
    expect((await record(copy)).history).toBeUndefined();
    expect(filesOf(copy, 'assets')).toEqual([]);
  });

  it('and is nowhere on the device when works aren’t kept', async () => {
    works = 'off';
    store().addPhotos([blank('o2', 'o2.png')]);
    step = add('o2');
    expose('o2', 4);
    flushWorks();
    await new Promise((resolve) => setTimeout(resolve, 100));
    store().removePhoto('o2');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect([...made.files.keys()]).toEqual([]);
  });
});
