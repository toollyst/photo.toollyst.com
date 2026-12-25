import {
  insertStep,
  type PhotoDocument,
  removeStep,
  takeSnapshot,
} from '@photo/doc';
import { renderEngine } from '@photo/engine';
import type { FileStore, Platform, Settings } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * What models drew for a photo's layers, kept with its work and in its
 * project file: which files are there as the photo is edited, what happens
 * without room, and that a photo opened again is given them. The engine
 * and the disk are stood in for.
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
    width: 100,
    height: 50,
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
  createPhoto: async (_blob: Blob, name: string, id = crypto.randomUUID()) => ({
    photo: blank(id, name),
  }),
  discardPhoto: () => {},
}));

vi.mock('../../src/features/open-photo/model/new-canvas', async (original) => ({
  ...(await original()),
  blankCanvas: async () => new Blob(['canvas'], { type: 'image/png' }),
}));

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
  setPhotoSnapshots,
  projectFile,
  openProject,
  unpackProject,
  answersOf,
} = await import('../../src/entities/photo');
const { noteAnswers } = await import('../../src/entities/photo/model/answers');
const { noteStepsMadeFrom } = await import(
  '../../src/entities/photo/model/made-from'
);
const { keepPhotoSnapshots, photoSnapshots } = await import(
  '../../src/features/snapshots'
);
const { startWorkSync, workPending, flushWorks, resetWorkSync } = await import(
  '../../src/features/works/model/sync'
);
const { virtualCopy } = await import('../../src/features/works/model/library');
const { openWork } = await import(
  '../../src/features/open-photo/model/open-work'
);

/** The disk: files by path, and the bytes it has room for. */
const files = new Map<string, Blob>();
const written: string[] = [];
let room = Number.POSITIVE_INFINITY;
let free: number | null = null;
const under = (path: string) => (name: string) =>
  name === path || name.startsWith(`${path}/`);
const disk: Partial<FileStore> = {
  read: async (path) => {
    const blob = files.get(path);
    return blob ? new File([blob], path) : null;
  },
  size: async (path) => files.get(path)?.size ?? null,
  write: async (path, data) => {
    const blob = typeof data === 'string' ? new Blob([data]) : data;
    if (path.includes('/answers/') && blob.size > room) {
      // As the web's: the name is made before the bytes are refused.
      files.set(path, new Blob());
      throw new DOMException('No room', 'QuotaExceededError');
    }
    written.push(path);
    files.set(path, blob);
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
let kept = true;
const settings: Partial<Settings> = {
  get: (key) => (key.includes('works') && !kept ? 'off' : null),
  set: () => {},
  remove: () => {},
};

const store = () => usePhotoStore.getState();
const answersIn = (id: string) =>
  [...files.keys()]
    .filter((path) => path.startsWith(`works/${id}/answers/`))
    .map((path) => path.split('/').at(-1))
    .sort();
const recordOf = async (id: string) =>
  JSON.parse((await files.get(`works/${id}/work.json`)?.text()) ?? 'null');

async function saved(id: string) {
  flushWorks();
  await vi.waitFor(
    () => {
      if (workPending(id)) throw new Error('still saving');
    },
    { timeout: 5000, interval: 10 },
  );
}

/** A photo with AI noise reduction on it, drawn: its answers are `full` and `copy`. */
async function denoised(id: string) {
  store().addPhotos([blank(id, `${id}.png`)]);
  setPhotoOrigin(id, { kind: 'canvas', background: null });
  store().edit(id, (now, others) =>
    insertStep(now, { toolId: 'layer:denoise', index: 0, others }),
  );
  const stepId = store().photos[id].steps[0].id;
  noteAnswers(id, { [stepId]: { full: 'denoise-full', copy: 'denoise-copy' } });
  await saved(id);
  return stepId;
}

const packed = vi.spyOn(renderEngine, 'pictureFile');
const given = vi.spyOn(renderEngine, 'givePictures');
const told = vi.spyOn(toast, 'add');
let stop: () => void;

beforeEach(() => {
  files.clear();
  written.length = 0;
  room = Number.POSITIVE_INFINITY;
  free = null;
  packed.mockReset().mockImplementation(async (key) => new Blob([`of ${key}`]));
  given.mockReset().mockImplementation(() => {});
  told.mockReset();
  registerPlatform({
    files: disk,
    settings,
    machine: { freeDisk: async () => free },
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

describe('what a model drew, kept with the work', () => {
  it('is written after the settings, named before, and given back as it opens', async () => {
    const stepId = await denoised('w1');
    expect(answersIn('w1')).toEqual(['denoise-copy', 'denoise-full']);
    const first = written.findIndex((path) => path.includes('/answers/'));
    expect(written.slice(0, first)).toContain('works/w1/work.json');
    expect(written.slice(0, first)).toContain('works/w1/document.json');
    expect((await recordOf('w1')).answers).toMatchObject({
      document: { [stepId]: { full: 'denoise-full', copy: 'denoise-copy' } },
      files: ['denoise-full', 'denoise-copy'],
    });

    store().removePhoto('w1');
    await saved('w1');
    await openWork('w1');
    expect(given).toHaveBeenCalledTimes(1);
    const [id, back] = given.mock.calls[0];
    expect(id).toBe('w1');
    expect(await back['denoise-full'].text()).toBe('of denoise-full');
    expect(Object.keys(back)).toHaveLength(2);
    // Saved again with nothing new: neither packed nor written again.
    packed.mockClear();
    store().renamePhoto('w1', 'again.png');
    await saved('w1');
    expect(packed).not.toHaveBeenCalled();
    expect(answersIn('w1')).toHaveLength(2);
  });

  it('goes once the photo uses another, or the layer is gone', async () => {
    const stepId = await denoised('w2');
    // Cropped and drawn again.
    noteAnswers('w2', { [stepId]: { full: 'denoise-2', copy: 'denoise-2c' } });
    await saved('w2');
    expect(answersIn('w2')).toEqual(['denoise-2', 'denoise-2c']);
    expect((await recordOf('w2')).answers.files).toEqual([
      'denoise-2',
      'denoise-2c',
    ]);
    store().edit('w2', (now) => removeStep(now, 0));
    await saved('w2');
    expect(answersIn('w2')).toEqual([]);
    expect((await recordOf('w2')).answers.files).toEqual([]);
  });

  it('is said when there is no room, and written once there is', async () => {
    room = 0;
    const stepId = await denoised('w3');
    const document = files.get('works/w3/document.json');
    expect(await document?.text()).toContain(stepId);
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0].title).toMatch(/No room/);
    // The empty file a refused write leaves is no answer: opened, none is given.
    store().removePhoto('w3');
    await saved('w3');
    await openWork('w3');
    expect(given).not.toHaveBeenCalled();
    room = Number.POSITIVE_INFINITY;
    store().renamePhoto('w3', 'again.png');
    await saved('w3');
    expect(files.get('works/w3/answers/denoise-full')?.size).toBeGreaterThan(0);
    // A disk with no room for one: nothing is packed for it.
    files.delete('works/w3/answers/denoise-full');
    packed.mockClear();
    free = 0;
    store().renamePhoto('w3', 'more.png');
    await saved('w3');
    expect(packed).not.toHaveBeenCalled();
    expect(told).toHaveBeenCalledTimes(2);
  });

  it('stays for the snapshots taken of it, as the photo is drawn again and opened again', async () => {
    const stepId = await denoised('w5');
    const drawnNow = () => {
      noteStepsMadeFrom('w5', store().photos.w5, [stepId]);
      usePhotoStore.setState(({ results }) => ({
        results: {
          ...results,
          w5: { steps: { [stepId]: {} } } as unknown as (typeof results)['w5'],
        },
      }));
    };
    const take = (id: string) =>
      keepPhotoSnapshots(
        'w5',
        takeSnapshot(photoSnapshots('w5'), store().photos.w5, id, 1, id),
      );
    // Not drawn yet as it is: none of it is the snapshot's.
    take('early');
    drawnNow();
    take('done');
    // Another picture under it: what the document uses goes on from there.
    noteAnswers('w5', { [stepId]: { full: 'denoise-2', copy: 'denoise-2c' } });
    await saved('w5');
    const { answers } = await recordOf('w5');
    expect(answers.document).toEqual({
      [stepId]: { full: 'denoise-2', copy: 'denoise-2c' },
    });
    expect(answers.snapshots).toEqual({
      done: { [stepId]: { full: 'denoise-full', copy: 'denoise-copy' } },
    });
    expect(answersIn('w5')).toEqual([
      'denoise-2',
      'denoise-2c',
      'denoise-copy',
      'denoise-full',
    ]);
    store().removePhoto('w5');
    await saved('w5');
    await openWork('w5');
    expect(Object.keys(given.mock.calls[0][1])).toContain('denoise-full');
    // Without the snapshot nothing uses it.
    keepPhotoSnapshots('w5', []);
    await saved('w5');
    expect(answersIn('w5')).toEqual(['denoise-2', 'denoise-2c']);
  });

  it('goes with a virtual copy, the snapshots’ left behind', async () => {
    const stepId = await denoised('w4');
    const { steps, groups } = store().photos.w4 as PhotoDocument;
    setPhotoSnapshots('w4', [
      { id: 's1', name: 'Before', at: 1, layers: { steps, groups } },
    ]);
    store().removePhoto('w4');
    await saved('w4');
    const copy = await virtualCopy('w4');
    expect(answersIn(copy)).toEqual(['denoise-copy', 'denoise-full']);
    expect((await recordOf(copy)).answers).toEqual({
      document: { [stepId]: { full: 'denoise-full', copy: 'denoise-copy' } },
      snapshots: {},
      files: ['denoise-full', 'denoise-copy'],
    });
  });
});

describe('what a model drew, in a project file', () => {
  it('goes in and comes back, to the snapshots too, whether works are kept or not', async () => {
    kept = false;
    try {
      const stepId = await denoised('p1');
      expect(files.size).toBe(0);
      const { blob } = await projectFile('p1');
      const project = await unpackProject(blob);
      expect([...(project.drawn?.keys() ?? [])]).toEqual([
        'denoise-full',
        'denoise-copy',
      ]);
      const id = await openProject(blob);
      expect(given.mock.calls[0][0]).toBe(id);
      expect(await given.mock.calls[0][1]['denoise-copy'].text()).toBe(
        'of denoise-copy',
      );
      expect(answersOf(store().photos[id]).document).toEqual({
        [stepId]: { full: 'denoise-full', copy: 'denoise-copy' },
      });
    } finally {
      kept = true;
    }
  });

  it('stays out of one handed to an agent, which opens all the same', async () => {
    await denoised('p2');
    const { blob } = await projectFile('p2', { answers: false });
    const project = await unpackProject(blob);
    expect(project.drawn).toBeUndefined();
    expect(project.document.steps).toHaveLength(1);
    given.mockClear();
    await openProject(blob);
    expect(given).not.toHaveBeenCalled();
  });
});
