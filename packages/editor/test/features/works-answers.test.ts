import {
  editStepProps,
  insertStep,
  type PhotoDocument,
  removeStep,
  type StepAnswers,
  takeSnapshot,
} from '@photo/doc';
import { renderEngine, type StepAnswer } from '@photo/engine';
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

/** What the person picks when a file is asked for. */
let pick: File[] = [];
vi.mock('../../src/features/open-photo/model/open-photos', () => ({
  pickPhotoFiles: async () => pick,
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

const { clearHistories } = await import(
  '../../src/features/works/model/histories'
);
const { registerPlatform } = await import('../../src/shared/platform');
const {
  usePhotoStore,
  setPhotoOrigin,
  setPhotoSnapshots,
  projectFile,
  openProject,
  unpackProject,
  answersOf,
  addAsset,
  setAssetOrigin,
} = await import('../../src/entities/photo');
const { answersKnown, noteAnswers } = await import(
  '../../src/entities/photo/model/answers'
);
const { keepPhotoSnapshots, photoSnapshots } = await import(
  '../../src/features/snapshots'
);
const {
  startWorkSync,
  workPending,
  flushWorks,
  resetWorkSync,
  rewriteKeptDocument,
} = await import('../../src/features/works/model/sync');
const { virtualCopy } = await import('../../src/features/works/model/library');
const { answersKeptSize } = await import(
  '../../src/features/works/model/answers'
);
const { findWaitingFile, openWork, skipWaitingFile } = await import(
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
/** The person's files the device finds again, by reference. */
const disked = new Map<string, File>();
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

type Given = Partial<StepAnswer> & { step: string; key: string };

/** A run drew the photo as it is now, all of it, with these answers. */
function drawn(id: string, answers: Given[], settled = new Map()) {
  const photo = store().photos[id];
  const done = new Map(photo.steps.map((step) => [step.id, []]));
  const all = answers.map(
    (each): StepAnswer => ({
      size: 'full',
      ask: 'denoise',
      on: [100, 50],
      look: { saw: 'under' },
      ...each,
    }),
  );
  noteAnswers(id, photo, { answers: all, done }, settled);
}
const noise = (step: string, full: string, copy: string): Given[] => [
  { step, key: full },
  { step, key: copy, size: 'copy' },
];
/** The keys a list has for a step, and whether each still holds there. */
const keptFor = (list: StepAnswers, step: string) =>
  Object.fromEntries(
    (list[step]?.more ?? []).map((each) => [each.key, each.now]),
  );

/** A photo with AI noise reduction on it, drawn: its answers are `full` and `copy`. */
async function denoised(id: string) {
  store().addPhotos([blank(id, `${id}.png`)]);
  setPhotoOrigin(id, { kind: 'canvas', background: null });
  store().edit(id, (now, others) =>
    insertStep(now, { toolId: 'layer:denoise', index: 0, others }),
  );
  const stepId = store().photos[id].steps[0].id;
  drawn(id, noise(stepId, 'denoise-full', 'denoise-copy'));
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
      open: async (ref: string) => disked.get(ref) ?? 'missing',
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

  it('goes once the photo uses another, and with the layer once its history goes too', async () => {
    const stepId = await denoised('w2');
    // Cropped and drawn again.
    drawn('w2', noise(stepId, 'denoise-2', 'denoise-2c'));
    await saved('w2');
    expect(answersIn('w2')).toEqual(['denoise-2', 'denoise-2c']);
    expect((await recordOf('w2')).answers.files).toEqual([
      'denoise-2',
      'denoise-2c',
    ]);
    store().edit('w2', (now) => removeStep(now, 0));
    await saved('w2');
    // Undone, the layer is there again, and no model runs.
    expect(answersIn('w2')).toEqual(['denoise-2', 'denoise-2c']);
    await clearHistories();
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
  });

  it('has the room it takes itself: a mask is kept where a photo’s pixels aren’t, and the layer that will run again is said once', async () => {
    store().addPhotos([blank('w6', 'w6.png')]);
    setPhotoOrigin('w6', { kind: 'canvas', background: null });
    for (const [toolId, values] of [
      ['layer:upscale', { factor: '2' }],
      ['layer:adjust', { mask: 'subject' }],
    ] as const) {
      store().edit('w6', (now, others) =>
        insertStep(now, { toolId, values, index: now.steps.length, others }),
      );
    }
    const steps = store().photos.w6.steps;
    const [upscale, tone] = ['layer:upscale', 'layer:adjust'].map(
      (toolId) => steps.find((step) => step.toolId === toolId)?.id as string,
    );
    // Past the margin the system keeps, nothing is left.
    free = 4 * 1024 ** 3;
    packed.mockImplementation(async (key, most = 0) =>
      key.startsWith('upscale') && most < 80e6
        ? 'too large'
        : new Blob([`of ${key}`]),
    );
    drawn('w6', [
      { step: upscale, key: 'upscale-big', ask: 'upscale x2' },
      { step: tone, key: 'subject-small', ask: 'subject' },
    ]);
    await saved('w6');
    expect(answersIn('w6')).toEqual(['subject-small']);
    expect(told).toHaveBeenCalledTimes(1);
    expect(told.mock.calls[0][0].description).toMatch(/: Upscale\.$/);
    // Not again at each save; once there is room, it is there.
    store().renamePhoto('w6', 'more.png');
    await saved('w6');
    expect(told).toHaveBeenCalledTimes(1);
    free = 5 * 1024 ** 3;
    store().renamePhoto('w6', 'room.png');
    await saved('w6');
    expect(answersIn('w6')).toEqual(['subject-small', 'upscale-big']);
    expect(told).toHaveBeenCalledTimes(1);
    const sizes = [...files]
      .filter(([path]) => path.includes('/answers/'))
      .map(([, { size }]) => size);
    expect(sizes).toHaveLength(2);
    expect(await answersKeptSize()).toBe(sizes[0] + sizes[1]);
  });

  it('is not said to lack room when its file only went meanwhile', async () => {
    const gone = new Blob(['x']);
    gone.slice = () =>
      ({
        arrayBuffer: () => Promise.reject(new Error('NotReadableError')),
      }) as unknown as Blob;
    room = 0;
    packed.mockImplementation(async () => gone);
    await denoised('w7');
    expect(answersIn('w7')).toHaveLength(2);
    expect(told).not.toHaveBeenCalled();
  });

  it('stays for the snapshots taken of it, as the photo is drawn again and opened again', async () => {
    const stepId = await denoised('w5');
    const take = (id: string) =>
      keepPhotoSnapshots(
        'w5',
        takeSnapshot(photoSnapshots('w5'), store().photos.w5, id, 1, id),
      );
    take('done');
    // Developed another way under it (a crop goes over it), and not drawn yet
    // as it is: none of what it had is that snapshot's.
    store().edit('w5', (now, others) =>
      insertStep(now, { toolId: 'layer:raw', index: 0, others }),
    );
    take('early');
    drawn('w5', noise(stepId, 'denoise-2', 'denoise-2c'));
    await saved('w5');
    const { answers } = await recordOf('w5');
    expect(keptFor(answers.document, stepId)).toEqual({
      'denoise-2': {},
      'denoise-2c': {},
    });
    expect(Object.keys(answers.snapshots)).toEqual(['done']);
    expect(keptFor(answers.snapshots.done, stepId)).toEqual({
      'denoise-full': {},
      'denoise-copy': {},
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
    // Without the snapshot only the history uses it, and without that nothing.
    keepPhotoSnapshots('w5', []);
    await saved('w5');
    expect(answersIn('w5')).toHaveLength(4);
    await clearHistories();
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
    const { answers } = await recordOf(copy);
    expect(answers).toMatchObject({
      snapshots: {},
      files: ['denoise-full', 'denoise-copy'],
    });
    // The copy opens with them as they are too: its layers are the same.
    await openWork(copy);
    const known = answersKnown(copy, store().photos[copy]);
    expect(Object.values(known?.bound ?? {}).map(({ key }) => key)).toEqual([
      'denoise-full',
      'denoise-copy',
    ]);
    expect(keptFor(answers.document, stepId)['denoise-full']).toEqual({});
  });
});

describe('what still holds of a work opened again', () => {
  /** A person's file on the disk. */
  const file = (name: string, size = 6, lastModified = 5) =>
    new File([new Uint8Array(size)], name, { type: 'image/png', lastModified });

  /**
   * A photo from the person's file: a tone under a sky mask on another, the
   * sky's answer given for it; a photo placed under that, when `reads` one,
   * or a `picture` from a file of its own (that alone on a clear canvas, as
   * a Photoshop file opens, when `clear`).
   */
  async function masked(
    id: string,
    reads?: string,
    { picture, clear }: { picture?: string; clear?: true } = {},
  ) {
    disked.set(`ref-${id}`, file(`${id}.png`));
    store().addPhotos([blank(id, `${id}.png`)]);
    setPhotoOrigin(
      id,
      clear
        ? { kind: 'canvas', background: null }
        : {
            kind: 'file',
            file: disked.get(`ref-${id}`) as File,
            ref: `ref-${id}`,
          },
    );
    if (picture) {
      const from = file(`${picture}.png`);
      disked.set(`ref-${picture}`, from);
      addAsset(from, picture);
      const part = { kind: 'whole' } as const;
      setAssetOrigin(picture, { file: from, part, ref: `ref-${picture}` });
    }
    const add = (toolId: string, values: Record<string, unknown>) => {
      store().edit(id, (now, others) =>
        insertStep(now, { toolId, values, index: now.steps.length, others }),
      );
      return store().photos[id].steps.at(-1)?.id as string;
    };
    if (reads) add('layer:image', { photos: [reads] });
    if (picture) add('layer:bitmap', { asset: picture });
    const under = add('layer:adjust', { exposure: 10 });
    const sky = add('layer:adjust', { saturation: 10, mask: 'subject' });
    const steps = store().photos[id].steps.map(({ id }) => id);
    expect(steps.slice(-2)).toEqual([under, sky]);
    const read = reads ? new Map([[reads, store().photos[reads]]]) : new Map();
    drawn(id, [{ step: sky, key: 'subject-m-1', ask: 'subject' }], read);
    await saved(id);
    return { under, sky };
  }
  const change = (id: string, step: string, values: Record<string, unknown>) =>
    store().edit(id, (now) =>
      editStepProps(
        now,
        step,
        Object.entries(values).map(([key, value]) => [`layer.${key}`, value]),
      ),
    );
  const boundOf = (id: string) =>
    Object.values(answersKnown(id, store().photos[id])?.bound ?? {}).map(
      ({ key }) => key,
    );
  const reopened = async (id: string) => {
    store().removePhoto(id);
    await saved(id);
    expect(await openWork(id)).toEqual({ opened: id });
  };

  it('is taken as it is until what it looked at changes, and again after an undo', async () => {
    const { under, sky } = await masked('h1');
    await reopened('h1');
    expect(boundOf('h1')).toEqual(['subject-m-1']);
    change('h1', sky, { saturation: 90, maskFeather: 4 });
    expect(boundOf('h1')).toEqual(['subject-m-1']);
    change('h1', under, { exposure: -40 });
    expect(boundOf('h1')).toEqual([]);
    // Found by its pixels still, whichever model gave it.
    expect(answersKnown('h1', store().photos.h1)?.keys).toEqual({
      [sky]: ['subject-m-1'],
    });
    store().undo('h1');
    expect(boundOf('h1')).toEqual(['subject-m-1']);
    // Kept before it is drawn (a star given): it says so still.
    await saved('h1');
    const { answers } = await recordOf('h1');
    expect(keptFor(answers.document, sky)).toEqual({ 'subject-m-1': {} });
    // Another version of it, drawn apart: a proposal.
    const photo = store().photos.h1;
    const proposed = {
      ...photo,
      steps: photo.steps.filter((step) => step.id !== under),
    };
    expect(answersKnown('h1', proposed)?.bound).toEqual({});
    expect(
      Object.keys(
        answersKnown('h1', { ...photo, steps: [...photo.steps] })?.bound ?? {},
      ),
    ).toHaveLength(1);
  });

  it('is nothing on a file that was changed, or picked again', async () => {
    const { sky } = await masked('h2');
    disked.set('ref-h2', file('h2.png', 6, 99));
    await reopened('h2');
    expect(boundOf('h2')).toEqual([]);
    expect(
      Object.keys(answersKnown('h2', store().photos.h2)?.keys ?? {}),
    ).toEqual([sky]);
  });

  it('is nothing once a file its layers read was saved anew, on a clear canvas too', async () => {
    for (const clear of [undefined, true] as const) {
      const id = clear ? 'h7' : 'h8';
      const picture = `px-${id}`;
      const { sky } = await masked(id, undefined, { picture, clear });
      await reopened(id);
      expect(boundOf(id)).toEqual(['subject-m-1']);
      disked.set(`ref-${picture}`, file(`${picture}.png`, 6, 99));
      await reopened(id);
      expect(boundOf(id)).toEqual([]);
      expect(
        Object.keys(answersKnown(id, store().photos[id])?.keys ?? {}),
      ).toEqual([sky]);
      // Kept before it is drawn again, it is still of the file as it was.
      await saved(id);
      await reopened(id);
      expect(boundOf(id)).toEqual([]);
      drawn(id, [{ step: sky, key: 'subject-m-2', ask: 'subject' }]);
      await saved(id);
      await reopened(id);
      expect(boundOf(id)).toEqual(['subject-m-2']);
    }
  });

  it('is nothing while a file its layers read is gone, nor of what was drawn without it, nor on one picked for it', async () => {
    const { sky } = await masked('h9', undefined, { picture: 'px-h9' });
    const from = disked.get('ref-px-h9') as File;
    const asked = async () => {
      store().removePhoto('h9');
      await saved('h9');
      disked.delete('ref-px-h9');
      expect(await openWork('h9')).toEqual({ pick: 'pictures' });
    };
    await asked();
    await skipWaitingFile();
    expect(boundOf('h9')).toEqual([]);
    drawn('h9', [{ step: sky, key: 'subject-without', ask: 'subject' }]);
    await saved('h9');
    disked.set('ref-px-h9', from);
    await reopened('h9');
    expect(boundOf('h9')).toEqual([]);
    drawn('h9', [{ step: sky, key: 'subject-m-1', ask: 'subject' }]);
    await reopened('h9');
    expect(boundOf('h9')).toEqual(['subject-m-1']);

    await asked();
    pick = [file('px-h9.png', 6, 99)];
    expect(await findWaitingFile()).toBe(true);
    expect(boundOf('h9')).toEqual([]);
  });

  it('is nothing in a snapshot either, on a file that was changed', async () => {
    await masked('s9');
    const photo = store().photos.s9;
    const snapshots = takeSnapshot(photoSnapshots('s9'), photo, 'then', 1, 's');
    keepPhotoSnapshots('s9', snapshots);
    await saved('s9');
    await reopened('s9');
    expect(boundOf('s9')).toEqual(['subject-m-1']);
    disked.set('ref-s9', file('s9.png', 6, 99));
    await reopened('s9');
    // And the next time, on the file as it is from then on.
    await saved('s9');
    await reopened('s9');
    expect(boundOf('s9')).toEqual([]);
  });

  it('is nothing once settings were matched into it while it was closed', async () => {
    const { under } = await masked('h3');
    store().removePhoto('h3');
    await saved('h3');
    await rewriteKeptDocument(
      'h3',
      async ({ document }) => {
        const at = document.steps.findIndex(({ id }) => id === under);
        const steps = document.steps.with(at, {
          ...document.steps[at],
          values: { ...document.steps[at].values, exposure: 70 },
        });
        return {
          document: { ...document, steps },
          linked: {},
          assets: new Map(),
          edit: { label: 'Matched' },
        };
      },
      () => false,
    );
    await openWork('h3');
    expect(boundOf('h3')).toEqual([]);
  });

  it('asks the photos it saw to be as they were, read or not yet', async () => {
    const { under: step } = await masked('r1');
    const { sky } = await masked('h4', 'r1');
    const { answers } = await recordOf('h4');
    const at = store().photos.r1.updatedAt;
    expect(keptFor(answers.document, sky)).toEqual({
      'subject-m-1': { r1: at },
    });
    await reopened('h4');
    expect(boundOf('h4')).toEqual(['subject-m-1']);
    // Edited since, and back as it was.
    change('r1', step, { exposure: 80 });
    expect(boundOf('h4')).toEqual([]);
    store().undo('r1');
    expect(boundOf('h4')).toEqual(['subject-m-1']);
    // Closed: nobody can tell.
    store().removePhoto('r1');
    expect(boundOf('h4')).toEqual([]);

    // Edited while the work that saw it was closed.
    await saved('r1');
    await openWork('r1');
    expect(boundOf('h4')).toEqual(['subject-m-1']);
    store().removePhoto('h4');
    await saved('h4');
    await new Promise((resolve) => setTimeout(resolve, 5));
    change('r1', step, { exposure: 80 });
    await openWork('h4');
    expect(boundOf('h4')).toEqual([]);
    store().undo('r1');
    // As it was, but nobody saw that it is: known by its pixels.
    expect(boundOf('h4')).toEqual([]);
  });

  it('asks the files of the photos it saw to be as they were too, whether models said anything for those or not', async () => {
    const shut = async (...ids: string[]) => {
      for (const id of ids) store().removePhoto(id);
      for (const id of ids) await saved(id);
    };
    /** The photo with a layer of its own over it (`over`), the file changed being its own or its layer's. */
    async function seeing(id: string, its: 'own' | 'layer') {
      const picture = its === 'layer' ? `px-${id}` : undefined;
      await masked(id, undefined, { picture });
      // Nothing a model said is that photo's.
      drawn(id, []);
      await saved(id);
      expect((await recordOf(id)).answers.document).toEqual({});
      const over = `over-${id}`;
      const { sky } = await masked(over, id);
      await shut(over, id);
      await openWork(id);
      await openWork(over);
      expect(boundOf(over)).toEqual(['subject-m-1']);
      await shut(over, id);
      const name = picture ?? id;
      disked.set(`ref-${name}`, file(`${name}.png`, 6, 99));
      return { over, sky };
    }
    for (const its of ['own', 'layer'] as const) {
      const id = `r-${its}`;
      const { over, sky } = await seeing(id, its);
      await openWork(id);
      await openWork(over);
      expect(boundOf(over)).toEqual([]);
      // Drawn with it as it is now, it holds: here, and in a project.
      await saved(id);
      const read = new Map([[id, store().photos[id]]]);
      drawn(over, [{ step: sky, key: 'subject-m-2', ask: 'subject' }], read);
      await saved(over);
      const { blob } = await projectFile(over);
      expect(boundOf(await openProject(blob))).toEqual(['subject-m-2']);
      await shut(over, id);
      await openWork(id);
      await openWork(over);
      expect(boundOf(over)).toEqual(['subject-m-2']);

      // Opened on it alone, and kept so, before what saw it opens again.
      const alone = `a-${its}`;
      const other = await seeing(alone, its);
      await openWork(alone);
      await saved(alone);
      await shut(alone);
      await openWork(alone);
      await openWork(other.over);
      expect(boundOf(other.over)).toEqual([]);
    }
  });

  it('says nothing of an answer drawn while a photo it saw was still being drawn', async () => {
    await masked('r2');
    const { sky } = await masked('h5', 'r2');
    const photo = store().photos.h5;
    drawn('h5', [{ step: sky, key: 'subject-m-2', ask: 'subject' }]);
    expect(keptFor(answersOf(photo).document, sky)).toEqual({
      'subject-m-2': undefined,
    });
    const read = new Map([['r2', store().photos.r2]]);
    drawn('h5', [{ step: sky, key: 'subject-m-2', ask: 'subject' }], read);
    expect(keptFor(answersOf(photo).document, sky)).toEqual({
      'subject-m-2': { r2: store().photos.r2.updatedAt },
    });
  });

  it('of the first lists is found by its pixels', async () => {
    const stepId = await denoised('h6');
    store().removePhoto('h6');
    await saved('h6');
    const record = await recordOf('h6');
    const first = { full: 'denoise-full', copy: 'denoise-copy' };
    record.answers = {
      document: { [stepId]: first },
      snapshots: {},
      files: Object.values(first),
    };
    files.set('works/h6/work.json', new Blob([JSON.stringify(record)]));
    // This window's own knowledge of it goes too.
    resetWorkSync();
    given.mockClear();
    await openWork('h6');
    expect(Object.keys(given.mock.calls[0][1])).toEqual([
      'denoise-full',
      'denoise-copy',
    ]);
    expect(answersKnown('h6', store().photos.h6)).toEqual({
      bound: {},
      keys: { [stepId]: ['denoise-full', 'denoise-copy'] },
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
      expect(keptFor(answersOf(store().photos[id]).document, stepId)).toEqual({
        'denoise-full': {},
        'denoise-copy': {},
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
