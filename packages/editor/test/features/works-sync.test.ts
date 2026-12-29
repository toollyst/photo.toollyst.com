import {
  insertStep,
  type PhotoDocument,
  readDocument,
  removeStep,
} from '@photo/doc';
import type { FileStore, Platform, Settings } from '@photo/platform';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * A work kept as its photo is edited, closed and opened again: what was
 * done last is what stays. The photo's pixels and the render worker are
 * stood in for; the store, the works' files (in memory) and the sync are
 * the app's.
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
    addEventListener: () => {},
    removeEventListener: () => {},
  },
});

const { registerPlatform } = await import('../../src/shared/platform');
const { usePhotoStore, setPhotoOrigin, setAssetOrigin, addAsset, assetBlob } =
  await import('../../src/entities/photo');
const { startWorkSync, workPending, worksWritten, flushWorks, resetWorkSync } =
  await import('../../src/features/works/model/sync');
const { changePhotoInfo } = await import(
  '../../src/features/works/model/library'
);
const { clearHistories } = await import(
  '../../src/features/works/model/histories'
);
const { editWorks } = await import('../../src/features/works/model/settings');
const { openWork } = await import(
  '../../src/features/open-photo/model/open-work'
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

/** The files the device finds again, by what it calls them. */
let refs: Map<File, string>;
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

const addAdjust = (id: string) =>
  store().edit(id, (now, others) =>
    insertStep(now, { toolId: 'layer:adjust', index: 0, others }),
  );

const kinds = (document: PhotoDocument | undefined) =>
  document?.steps.map((step) => step.toolId);

beforeEach(() => {
  made = memoryFiles();
  refs = new Map();
  registerPlatform({
    files: made.store,
    settings,
    photos: {
      forget: async () => {},
      remember: async (file: File) => refs.get(file) ?? null,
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

describe('a work closed and opened again at once (RT-71)', () => {
  it('opens with the last edit, and keeps it', async () => {
    await openCanvas('w1');
    addAdjust('w1');
    store().removePhoto('w1');
    expect(await openWork('w1')).toEqual({ opened: 'w1' });
    expect(kinds(store().photos.w1)).toEqual(['layer:adjust']);
    await saved('w1');
    expect(kinds(await keptDocument('w1'))).toEqual(['layer:adjust']);
  });

  it('keeps stars given while it opens', async () => {
    await openCanvas('w2');
    store().removePhoto('w2');
    await saved('w2');
    const opening = openWork('w2');
    const rated = changePhotoInfo(['w2'], { rating: 4 });
    await Promise.all([opening, rated]);
    expect(store().photos.w2?.info?.rating).toBe(4);
    await saved('w2');
    expect((await keptRecord('w2')).info.rating).toBe(4);
  });

  it('keeps an edit made on many works while it opens', async () => {
    await openCanvas('w3');
    store().removePhoto('w3');
    await saved('w3');
    const opening = openWork('w3');
    const batch = editWorks(['w3'], (document) =>
      insertStep(document, { toolId: 'layer:adjust', index: 0, others: [] }),
    );
    await Promise.all([opening, batch]);
    expect(kinds(store().photos.w3)).toEqual(['layer:adjust']);
    await saved('w3');
    expect(kinds(await keptDocument('w3'))).toEqual(['layer:adjust']);
  });
});

describe('a work whose picture is being made', () => {
  it('keeps what is changed while a model works on it, and at once when the window goes', async () => {
    await openCanvas('m1');
    usePhotoStore.setState({ computing: { m1: true } });
    addAdjust('m1');
    // No longer than a few seconds, however long the model takes.
    await vi.waitFor(
      async () =>
        expect(kinds(await keptDocument('m1'))).toEqual(['layer:adjust']),
      { timeout: 6000, interval: 50 },
    );
    addAdjust('m1');
    const asked = Date.now();
    expect(await worksWritten()).toBe(true);
    expect(Date.now() - asked).toBeLessThan(5000);
    expect(kinds(await keptDocument('m1'))).toHaveLength(2);
    usePhotoStore.setState({ computing: {} });
  }, 15_000);
});

describe('a closed work’s pixels', () => {
  it('refers to the file of a picture put on just before it closed, and copies nothing', async () => {
    await openCanvas('w7');
    const logo = new File(['a logo'], 'logo.png', { type: 'image/png' });
    refs.set(logo, '/pictures/logo.png');
    addAsset(logo, 'px-7');
    setAssetOrigin('px-7', { file: logo, part: { kind: 'whole' } });
    store().edit('w7', (now, others) =>
      insertStep(now, {
        toolId: 'layer:bitmap',
        index: 0,
        others,
        values: { asset: 'px-7' },
      }),
    );
    store().removePhoto('w7');
    await saved('w7');
    const { assets, linked } = await keptRecord('w7');
    expect(assets).toEqual([]);
    expect(linked['px-7']).toMatchObject({ ref: '/pictures/logo.png' });
    expect(made.files.has('works/w7/assets/px-7')).toBe(false);
  });

  it('keeps a font the photo came to hold just before it closed (RT-61)', async () => {
    await openCanvas('w4');
    addAsset(new Blob(['font bytes'], { type: 'font/ttf' }), 'font-4');
    usePhotoStore.setState((state) => ({
      photos: {
        ...state.photos,
        w4: {
          ...state.photos.w4,
          library: {
            fonts: [{ id: 'font-4', name: 'F', family: 'F', style: '' }],
          },
          updatedAt: 2,
        },
      },
    }));
    store().removePhoto('w4');
    expect(assetBlob('font-4')).toBeNull();
    await saved('w4');
    expect((await keptRecord('w4')).assets).toEqual(['font-4']);
    expect(made.files.has('works/w4/assets/font-4')).toBe(true);
  });

  it('lets go of pixels a batch edit stops drawing once its history goes (RT-75)', async () => {
    await openCanvas('w5');
    addAsset(new Blob(['pixels'], { type: 'image/png' }), 'px-5');
    store().edit('w5', (now, others) =>
      insertStep(now, {
        toolId: 'layer:bitmap',
        index: 0,
        others,
        values: { asset: 'px-5' },
      }),
    );
    await saved('w5');
    store().removePhoto('w5');
    await saved('w5');
    expect((await keptRecord('w5')).assets).toEqual(['px-5']);
    await editWorks(['w5'], (document) =>
      removeStep(
        document,
        document.steps.findIndex((step) => step.toolId === 'layer:bitmap'),
      ),
    );
    // Undone once it is open, it draws them again.
    expect((await keptRecord('w5')).assets).toEqual(['px-5']);
    await clearHistories();
    expect((await keptRecord('w5')).assets).toEqual([]);
    expect(made.files.has('works/w5/assets/px-5')).toBe(false);
  });

  it('keeps the files a batch edit brings, as a preset’s LUT table (RT-165)', async () => {
    await openCanvas('w6');
    store().removePhoto('w6');
    await saved('w6');
    const table = new Blob(['float32 table']);
    await editWorks(['w6'], (document) => {
      const made = insertStep(document, {
        toolId: 'layer:lut',
        index: 0,
        others: [],
        values: { lut: { name: 'Film.cube', asset: 'table-6' } },
      });
      return made && { ...made, assets: { 'table-6': table } };
    });
    expect((await keptRecord('w6')).assets).toEqual(['table-6']);
    expect(await made.files.get('works/w6/assets/table-6')?.text()).toBe(
      'float32 table',
    );
  });
});
