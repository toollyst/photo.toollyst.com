import {
  addFontFile,
  applyGraphicStyle,
  defineGraphicStyle,
  defineTextStyle,
  type Edit,
  fontFileValue,
  insertStep,
  type PhotoDocument,
} from '@photo/doc';
import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The shared library is kept in the device's file store, an item a file,
 * with the files its styles name (RT-159): a photo that takes a style from
 * it gets the pattern's picture and the font file too, even once the photo
 * it was saved from has let them go.
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const {
  removeFromSharedLibrary,
  saveToSharedLibrary,
  sharedLibrary,
  sharedLibraryItems,
  takeFromSharedLibrary,
} = await import('../../src/features/libraries');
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

/** No settings: the library never goes there. */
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

/**
 * A photo with a graphic style repeating a picture and a character style
 * in a font file, both its assets.
 */
function stocked(id: string) {
  const picture = addAsset(new Blob(['png bytes'], { type: 'image/png' }));
  const font = addAsset(new Blob(['otf bytes'], { type: 'font/otf' }));
  open(id);
  const shape = edit(id, (photo, others) =>
    insertStep(photo, {
      toolId: 'layer:shape',
      index: 0,
      others,
      values: {
        fillStyle: 'pattern',
        fillPattern: 'image',
        fillPatternImage: picture,
      },
    }),
  );
  edit(id, (photo) =>
    addFontFile(photo, {
      id: font,
      name: 'Brand Sans',
      family: 'Brand Sans',
      style: 'Regular',
    }),
  );
  edit(id, (photo) =>
    defineGraphicStyle(photo, { from: shape as string, name: 'Tiles' }),
  );
  edit(id, (photo) =>
    defineTextStyle(photo, 'character', {
      name: 'Brand',
      style: { font: fontFileValue(font) },
    }),
  );
  return { picture, font };
}

describe('the shared library kept on the device (RT-159)', () => {
  let made: ReturnType<typeof memoryFiles>;

  beforeEach(() => {
    made = memoryFiles();
    registerPlatform(platformOf(made.store));
    usePhotoStore.setState({ photos: {} });
  });

  it('keeps the files a style names, and a photo taking it gets them', async () => {
    const { picture, font } = stocked('a');
    const ids = await saveToSharedLibrary('a');
    expect(ids).toHaveLength(2);
    expect(made.files.has(`shared-library/assets/${picture}`)).toBe(true);
    expect(made.files.has(`shared-library/assets/${font}`)).toBe(true);

    // The photo it came from is gone, its assets let go; a new visit.
    usePhotoStore.setState({ photos: {} });
    forgetAssets([picture, font]);
    expect(assetBlob(picture)).toBeNull();
    registerPlatform(platformOf({ ...made.store }));

    expect(
      (await sharedLibrary()).map(({ kind, name, assets }) => ({
        kind,
        name,
        assets,
      })),
    ).toEqual([
      { kind: 'characterStyles', name: 'Brand', assets: [font] },
      { kind: 'graphicStyles', name: 'Tiles', assets: [picture] },
    ]);

    open('b');
    const shape = edit('b', (photo, others) =>
      insertStep(photo, { toolId: 'layer:shape', index: 0, others }),
    ) as string;
    const taken = await takeFromSharedLibrary('b');
    expect(taken).toHaveLength(2);
    expect(await assetBlob(picture)?.text()).toBe('png bytes');
    expect(assetBlob(picture)?.type).toBe('image/png');
    expect(await assetBlob(font)?.text()).toBe('otf bytes');
    const b = photoOf('b');
    expect(b.library?.fonts).toEqual([
      { id: font, name: 'Brand Sans', family: 'Brand Sans', style: 'Regular' },
    ]);
    expect(b.library?.characterStyles?.[0].style.font).toBe(
      fontFileValue(font),
    );

    // Put on a layer, the style's pattern is the picture the photo has.
    const style = b.library?.graphicStyles?.[0].id as string;
    edit('b', (photo) => applyGraphicStyle(photo, [shape], style));
    const values = photoOf('b').steps.find((step) => step.id === shape)?.values;
    expect(values?.fillPatternImage).toBe(picture);
  });

  it('says why a save fails, and keeps none of it', async () => {
    stocked('a');
    made.state.failing = 'index.json';
    await expect(saveToSharedLibrary('a')).rejects.toThrow(
      'Couldn’t save to the library: The disk is full.',
    );
    expect([...made.files.keys()]).toEqual([]);
    made.state.failing = null;
    expect(await sharedLibrary()).toEqual([]);
  });

  it('refuses a style whose file the photo doesn’t have', async () => {
    const { picture } = stocked('a');
    forgetAssets([picture]);
    await expect(saveToSharedLibrary('a')).rejects.toThrow(
      `Couldn’t save to the library: the photo doesn’t have the file ${picture} that a style uses.`,
    );
    expect([...made.files.keys()]).toEqual([]);
  });

  it('saving again by name replaces the item, and a file no item names goes', async () => {
    const { picture } = stocked('a');
    await saveToSharedLibrary('a');
    const [, tiles] = await sharedLibrary();
    // The same look, now without its picture.
    const other = addAsset(new Blob(['other'], { type: 'image/png' }));
    const shape = edit('a', (photo, others) =>
      insertStep(photo, {
        toolId: 'layer:shape',
        index: 0,
        others,
        values: {
          fillStyle: 'pattern',
          fillPattern: 'image',
          fillPatternImage: other,
        },
      }),
    ) as string;
    const style = photoOf('a').library?.graphicStyles?.[0].id;
    edit('a', (photo) =>
      defineGraphicStyle(photo, { from: shape, id: style, name: 'Tiles' }),
    );
    expect(await saveToSharedLibrary('a')).toContain(tiles.id);
    const listed = await sharedLibrary();
    expect(listed.map((entry) => entry.id)).toContain(tiles.id);
    expect(listed.find((entry) => entry.id === tiles.id)?.assets).toEqual([
      other,
    ]);
    expect(made.files.has(`shared-library/assets/${picture}`)).toBe(false);
    expect(made.files.has(`shared-library/assets/${other}`)).toBe(true);

    expect(await removeFromSharedLibrary([tiles.id])).toBe(true);
    expect(made.files.has(`shared-library/items/${tiles.id}.json`)).toBe(false);
    expect(made.files.has(`shared-library/assets/${other}`)).toBe(false);
    expect(await removeFromSharedLibrary([tiles.id])).toBe(false);
  });

  it('keeps a custom shape past 10 MB, still there after a reload', async () => {
    // As a path keeps its points: five places.
    const round = (n: number) => Math.round(n * 100000) / 100000;
    const points = Array.from({ length: 200_000 }, (_, at) => {
      const x = (at % 1000) / 1000 + 0.00012;
      const y = Math.floor(at / 1000) / 200 + 0.00045;
      return {
        x: round(x),
        y: round(y),
        in: { x: round(x - 0.00011), y: round(y + 0.00022) },
        out: { x: round(x + 0.00011), y: round(y - 0.00022) },
      };
    });
    const shape = {
      id: 'big',
      name: 'Coastline',
      style: {
        path: [{ closed: true, points }],
        aspect: 1.5,
        fillRule: 'nonzero' as const,
      },
    };
    open('a', { ...EMPTY, library: { shapes: [shape] } });
    const [id] = (await saveToSharedLibrary('a')) ?? [];
    const bytes =
      (await made.files.get(`shared-library/items/${id}.json`)?.size) ?? 0;
    expect(bytes).toBeGreaterThan(10_000_000);

    registerPlatform(platformOf({ ...made.store }));
    const { items } = await sharedLibraryItems([id]);
    expect(items.shapes?.[0].name).toBe('Coastline');
    expect(items.shapes?.[0].style.path[0].points).toHaveLength(200_000);
    expect(items.shapes?.[0].style.path[0].points[123]).toEqual(points[123]);
  }, 60_000);
});
