import { type Edit, insertStep, type PhotoDocument } from '@photo/doc';
import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Develop presets are kept in the device's file store, a preset a file,
 * with the files their settings name (RT-165): a photo a preset goes on
 * gets the LUT's table too, even once the photo it was made from has let
 * it go, and a preset is as large as the disk lets it be.
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const {
  developPreset,
  developPresets,
  removeDevelopPreset,
  renameDevelopPreset,
  saveDevelopPreset,
} = await import('../../src/features/works');
const { editsOfPreset, pasteEdits } = await import(
  '../../src/widgets/put-on-photos'
);
const { usePhotoStore, addAsset, assetBlob, forgetAssets } = await import(
  '../../src/entities/photo'
);
const { registerPlatform } = await import('../../src/shared/platform');

/** Files in memory, by path; a write to a path ending in `failing` fails, as on a full disk. */
function memoryFiles() {
  const files = new Map<string, Blob>();
  const state = { failing: null as string | null };
  const store: Partial<FileStore> = {
    read: async (path) => {
      const blob = files.get(path);
      return blob === undefined ? null : new File([blob], path);
    },
    write: async (path, data) => {
      if (state.failing !== null && path.endsWith(state.failing))
        throw new Error('The disk is full.');
      files.set(path, typeof data === 'string' ? new Blob([data]) : data);
    },
    remove: async (path) => {
      for (const name of [...files.keys()]) {
        if (name === path || name.startsWith(`${path}/`)) files.delete(name);
      }
    },
  };
  return { files, state, store };
}

/** No settings: presets never go there. */
const platformOf = (store: Partial<FileStore>) =>
  ({ files: store }) as unknown as Platform;

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

/** An open photo with this document. */
function open(id: string, document: PhotoDocument = EMPTY) {
  usePhotoStore.setState((state) => ({
    order: [...state.order, id],
    photos: {
      ...state.photos,
      [id]: {
        id,
        name: `${id}.png`,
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
        createdAt: 1,
        updatedAt: 1,
        ...document,
      } as never,
    },
  }));
}

const photoOf = (id: string) => usePhotoStore.getState().photos[id];

const edit = <T>(
  id: string,
  make: (photo: PhotoDocument, others: string[]) => Edit<T> | null,
) => usePhotoStore.getState().edit(id, make) as T;

const add = (id: string, toolId: string, values: Record<string, unknown>) =>
  edit(id, (photo, others) =>
    insertStep(photo, {
      toolId,
      // Under any layers: the photo’s own settings.
      index: 0,
      others,
      values,
    }),
  );

/** Darker in the sky, brushed off the roof by hand. */
const SKY_AREA = {
  parts: [
    { op: 'add', shape: { kind: 'sky' } },
    {
      op: 'subtract',
      shape: {
        kind: 'paint',
        strokes: [{ erase: false, size: 4, points: [0.1, 0.6, 0.5, 0.65] }],
      },
    },
  ],
  feather: 3,
  invert: false,
};

/** A photo graded through a LUT, its sky darker: the table one of its assets. */
function graded(id: string) {
  const table = addAsset(
    new Blob(['float32 table'], { type: 'application/octet-stream' }),
  );
  open(id);
  add(id, 'layer:lut', { lut: { name: 'Film.cube', asset: table } });
  add(id, 'layer:adjust', {
    exposure: -35,
    mask: 'area',
    maskSelection: SKY_AREA,
  });
  return table;
}

const own = (id: string, toolId: string) =>
  photoOf(id)?.steps.find((step) => step.toolId === toolId && !step.groupId);

describe('develop presets kept on the device (RT-165)', () => {
  let made: ReturnType<typeof memoryFiles>;

  beforeEach(() => {
    made = memoryFiles();
    registerPlatform(platformOf(made.store));
    usePhotoStore.setState({ photos: {}, order: [] });
  });

  it('keeps the LUT table its settings name, and a photo it goes on gets it', async () => {
    const table = graded('a');
    const saved = await saveDevelopPreset('a', {
      name: 'Film',
      parts: ['color', 'masks'],
    });
    expect(saved?.parts).toEqual(['color', 'masks']);
    expect(made.files.has(`develop-presets/assets/${table}`)).toBe(true);
    const lut = own('a', 'layer:lut')?.values.lut;
    const local = photoOf('a')?.steps.find(
      (step) => step.values.mask === 'area',
    )?.values.maskSelection;

    // The photo it came from is gone, its assets let go; a new visit.
    usePhotoStore.setState({ photos: {}, order: [] });
    forgetAssets([table]);
    expect(assetBlob(table)).toBeNull();
    registerPlatform(platformOf({ ...made.store }));

    expect(await developPresets()).toEqual([
      { name: 'Film', parts: ['color', 'masks'] },
    ]);
    open('b');
    add('b', 'layer:adjust', { exposure: 10 });
    const film = await editsOfPreset('film');
    if (!film) throw new Error('The preset is there.');
    const { parts } = film;
    const done = await pasteEdits(film, ['b', 'gone'], {
      parts,
      amount: 100,
      light: null,
    });
    expect(done).toMatchObject({ changed: ['b'], failed: ['gone'] });
    expect(await assetBlob(table)?.text()).toBe('float32 table');
    expect(assetBlob(table)?.type).toBe('application/octet-stream');
    expect(own('b', 'layer:lut')?.values.lut).toEqual(lut);
    const area = photoOf('b')?.steps.find(
      (step) => step.values.mask === 'area',
    );
    expect(area?.values.maskSelection).toEqual(local);
    expect(area?.values.exposure).toBe(-35);
    // The photo's own Adjust stays: no part of it is in the preset.
    expect(own('b', 'layer:adjust')?.values.exposure).toBe(10);
  });

  it('a save that fails says why and keeps the presets as they were', async () => {
    const table = graded('a');
    await saveDevelopPreset('a', { name: 'Film', parts: ['color'] });
    const before = new Map(made.files);
    add('a', 'layer:tone', { highlights: -40 });
    // Another file: what a new LUT's table would be.
    const other = addAsset(new Blob(['other table']));
    add('a', 'layer:lut', { lut: { name: 'Other.cube', asset: other } });

    made.state.failing = 'index.json';
    await expect(
      saveDevelopPreset('a', { name: 'film', parts: ['color', 'tone'] }),
    ).rejects.toThrow('Couldn’t save the preset: The disk is full.');
    expect(new Map(made.files)).toEqual(before);
    await expect(removeDevelopPreset('Film')).rejects.toThrow(
      'Couldn’t change the presets: The disk is full.',
    );
    made.state.failing = null;

    // What was kept is whole, and still goes on as it was.
    expect(await developPresets()).toEqual([
      { name: 'Film', parts: ['color'] },
    ]);
    const kept = await developPreset('FILM');
    expect(Object.keys(kept?.assets ?? {})).toEqual([table]);
    expect(kept?.preset.steps.map((step) => step.toolId)).toEqual([
      'layer:lut',
    ]);
  });

  it('refuses a setting whose file the photo doesn’t have', async () => {
    const table = graded('a');
    forgetAssets([table]);
    await expect(
      saveDevelopPreset('a', { name: 'Film', parts: ['color'] }),
    ).rejects.toThrow(
      `Couldn’t save the preset: the photo doesn’t have the file ${table} that a setting uses.`,
    );
    expect([...made.files.keys()]).toEqual([]);
  });

  it('saving again by name replaces it, and a file no preset names goes', async () => {
    const table = graded('a');
    await saveDevelopPreset('a', { name: 'Film', parts: ['color'] });
    await saveDevelopPreset('a', { name: 'Sky', parts: ['masks'] });
    // Film again, now without its LUT.
    edit('a', (photo) => ({
      label: 'Off',
      steps: photo.steps.filter((step) => step.toolId !== 'layer:lut'),
      selection: photo.selection,
      result: undefined,
    }));
    add('a', 'layer:hue', { saturation: 20 });
    await saveDevelopPreset('a', { name: 'film', parts: ['color'] });
    expect((await developPresets()).map((each) => each.name)).toEqual([
      'Sky',
      'film',
    ]);
    expect(made.files.has(`develop-presets/assets/${table}`)).toBe(false);
    const presetFiles = [...made.files.keys()].filter((path) =>
      path.startsWith('develop-presets/presets/'),
    );
    expect(presetFiles).toHaveLength(2);

    expect(await removeDevelopPreset('SKY')).toBe(true);
    expect(await removeDevelopPreset('Sky')).toBe(false);
    expect(
      [...made.files.keys()].filter((path) =>
        path.startsWith('develop-presets/presets/'),
      ),
    ).toHaveLength(1);
  });

  it('is called otherwise, unless another is called so', async () => {
    graded('a');
    await saveDevelopPreset('a', { name: 'Film', parts: ['color'] });
    await saveDevelopPreset('a', { name: 'Sky', parts: ['masks'] });
    expect(await renameDevelopPreset('Film', 'sky')).toBe(false);
    expect(await renameDevelopPreset('film', ' FILM 2 ')).toBe(true);
    expect((await developPresets()).map((each) => each.name)).toEqual([
      'FILM 2',
      'Sky',
    ]);
    expect((await developPreset('film 2'))?.preset.name).toBe('FILM 2');
    expect(await developPreset('Film')).toBeNull();
  });

  it('keeps a retouching preset past 5 MB, still there after a reload', async () => {
    const strokes = Array.from({ length: 400 }, (_, n) => ({
      erase: false,
      size: 3,
      points: Array.from(
        { length: 2000 },
        (_, at) => Math.round(((n * 2000 + at) % 9973) * 1.00003) / 9973,
      ),
    }));
    open('a');
    add('a', 'layer:heal', { strokes });
    await saveDevelopPreset('a', { name: 'Clean sensor', parts: ['retouch'] });
    const [path] = [...made.files.keys()].filter((each) =>
      each.startsWith('develop-presets/presets/'),
    );
    expect(made.files.get(path)?.size ?? 0).toBeGreaterThan(5_000_000);

    registerPlatform(platformOf({ ...made.store }));
    const kept = await developPreset('Clean sensor');
    const heal = kept?.preset.steps.find(
      (step) => step.toolId === 'layer:heal',
    );
    expect(heal?.values.strokes).toEqual(strokes);
  }, 60_000);
});
