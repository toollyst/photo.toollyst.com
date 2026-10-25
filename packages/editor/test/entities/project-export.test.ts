import { insertStep, NO_INFO, stepRefs } from '@photo/doc';
import { layerSchema, layerSpecs } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it, vi } from 'vitest';

import { readFileMetadata } from '../../src/shared/lib/file-metadata';

/*
 * Export › Project from the open photos: what goes in the file, and what
 * the person is told was left out.
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

vi.mock('../../src/entities/photo/lib/create-photo', () => ({
  createPhoto: async (_blob: Blob, name: string, id = crypto.randomUUID()) => ({
    photo: { ...blank(id), name },
  }),
  discardPhoto: () => {},
}));

const {
  usePhotoStore,
  projectFile,
  unpackProject,
  addAsset,
  assetBlob,
  openProject,
} = await import('../../src/entities/photo');

function blank(id: string) {
  return {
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
    steps: [],
    groups: {},
    selection: { kind: 'output' as const },
    createdAt: 1,
    updatedAt: 1,
  };
}

const store = () => usePhotoStore.getState();

const addBitmap = (id: string, asset: string) =>
  store().edit(id, (now, others) =>
    insertStep(now, {
      toolId: 'layer:bitmap',
      index: 0,
      others,
      values: { asset },
    }),
  );

describe('Export › Project', () => {
  it('saves what pixels are here and names the layers whose aren’t (RT-74)', async () => {
    store().addPhotos([blank('p1')]);
    addAsset(new Blob(['here'], { type: 'image/png' }), 'here-1');
    addBitmap('p1', 'here-1');
    addBitmap('p1', 'gone-1');
    const made = await projectFile('p1');
    expect(made.missing).toEqual([getTool('layer:bitmap')?.name]);
    const read = await unpackProject(made.blob);
    expect([...read.assets.keys()]).toEqual(['here-1']);
    expect(read.document.steps).toHaveLength(2);
  });
});

/** Every layer kind that reads other photos, and the setting it reads them by. */
const READERS = Object.values(layerSpecs).flatMap((spec) =>
  Object.entries(layerSchema(spec))
    .filter(([, prop]) => prop.type === 'photos')
    .map(([key]) => ({ kind: spec.kind, key })),
);

describe('a project whose layers read other photos (RT-72)', () => {
  it('has a layer of each kind that reads them', () => {
    expect(READERS.length).toBeGreaterThanOrEqual(8);
  });

  for (const { kind, key } of READERS) {
    it(`${kind}: opens with the photos it reads, its layers on them`, async () => {
      const main = `main-${kind}`;
      const other = `other-${kind}`;
      store().addPhotos([blank(main), blank(other)]);
      usePhotoStore.setState((state) => ({
        photos: {
          ...state.photos,
          [main]: {
            ...state.photos[main],
            steps: [
              {
                id: 's',
                toolId: `layer:${kind}`,
                values: { [key]: [other] },
                enabled: true,
              },
            ],
          },
        },
      }));
      const { blob } = await projectFile(main);
      // Opened on another device: neither photo is open there.
      store().removePhoto(main);
      store().removePhoto(other);
      const opened = await openProject(blob);
      const refs = stepRefs(store().photos[opened]?.steps ?? []);
      expect(refs).toHaveLength(1);
      expect(store().photos[refs[0]]?.name).toBe(`${other}.png`);
    });
  }

  it('names the layers that read a photo that isn’t open', async () => {
    store().addPhotos([blank('alone')]);
    usePhotoStore.setState((state) => ({
      photos: {
        ...state.photos,
        alone: {
          ...state.photos.alone,
          steps: [
            {
              id: 's',
              toolId: 'layer:image',
              values: { photos: ['closed-long-ago'] },
              enabled: true,
            },
          ],
        },
      },
    }));
    const made = await projectFile('alone');
    expect(made.missing).toEqual([getTool('layer:image')?.name]);
  });
});

describe('a project whose asset ids the window already holds (RT-168)', () => {
  async function projectNaming(id: string, bytes: string) {
    store().addPhotos([blank(`made-${bytes}`)]);
    addAsset(new Blob([bytes], { type: 'image/png' }), id);
    addBitmap(`made-${bytes}`, id);
    const { blob } = await projectFile(`made-${bytes}`);
    store().removePhoto(`made-${bytes}`);
    return blob;
  }

  const openedAsset = (photoId: string) =>
    String(store().photos[photoId]?.steps[0]?.values.asset);

  it('keeps the window’s pixels and opens the project’s under an id of its own', async () => {
    const blob = await projectNaming('shared-id', 'theirs');
    // An open photo's pixels under the same id.
    addAsset(new Blob(['mine'], { type: 'image/png' }), 'shared-id');
    const opened = await openProject(blob);
    expect(await assetBlob('shared-id')?.text()).toBe('mine');
    const own = openedAsset(opened);
    expect(own).not.toBe('shared-id');
    expect(await assetBlob(own)?.text()).toBe('theirs');
  });

  it('reads the same pixels under their id when the window has them', async () => {
    const blob = await projectNaming('same-id', 'same');
    const opened = await openProject(blob);
    expect(openedAsset(opened)).toBe('same-id');
    expect(await assetBlob('same-id')?.text()).toBe('same');
  });
});

/** A JPEG whose EXIF says it was taken at 37°30'N 127°E. */
function placedJpeg(): Blob {
  const tiff = new Uint8Array(128);
  const view = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 42, 0], 0);
  view.setUint32(4, 8, true);
  // IFD0: the GPS IFD's pointer.
  view.setUint16(8, 1, true);
  view.setUint16(10, 0x8825, true);
  view.setUint16(12, 4, true);
  view.setUint32(14, 1, true);
  view.setUint32(18, 26, true);
  // GPS: N, 37/1 30/1 0/1, E, 127/1 0/1 0/1.
  const entries: [number, number, number, number][] = [
    [1, 2, 2, 0x4e],
    [2, 5, 3, 80],
    [3, 2, 2, 0x45],
    [4, 5, 3, 104],
  ];
  view.setUint16(26, entries.length, true);
  entries.forEach(([tag, type, count, value], i) => {
    const at = 28 + i * 12;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
    if (type === 2) tiff[at + 8] = value;
    else view.setUint32(at + 8, value, true);
  });
  [37, 1, 30, 1, 0, 1].forEach((n, i) => {
    view.setUint32(80 + i * 4, n, true);
  });
  [127, 1, 0, 1, 0, 1].forEach((n, i) => {
    view.setUint32(104 + i * 4, n, true);
  });
  const head = [...'Exif\0\0'].map((c) => c.charCodeAt(0));
  const length = head.length + tiff.length + 2;
  return new Blob(
    [
      new Uint8Array([
        0xff,
        0xd8,
        0xff,
        0xe1,
        length >> 8,
        length & 0xff,
        ...head,
        ...tiff,
        0xff,
        0xd9,
      ]),
    ],
    { type: 'image/jpeg' },
  );
}

describe('a project for an AI kept from where photos were taken (RT-172)', () => {
  const placeOf = async (blob: Blob | null | undefined) =>
    readFileMetadata(new Uint8Array(await (blob ?? new Blob()).arrayBuffer()))
      .gps;

  it('carries no place, of the photo or a picture on it; the person’s own does', async () => {
    const id = 'placed';
    store().addPhotos([
      {
        ...blank(id),
        source: { ...blank(id).source, blob: placedJpeg() },
        info: { ...NO_INFO, location: { latitude: 35.18, longitude: 129.08 } },
      },
    ]);
    addAsset(placedJpeg(), 'placed-picture');
    addBitmap(id, 'placed-picture');

    const theirs = await unpackProject((await projectFile(id)).blob);
    expect(theirs.info?.location).toEqual({
      latitude: 35.18,
      longitude: 129.08,
    });
    expect(await placeOf(theirs.source.blob)).toEqual({
      latitude: 37.5,
      longitude: 127,
    });
    expect(await placeOf(theirs.assets.get('placed-picture'))).toBeDefined();

    const forAi = await unpackProject(
      (await projectFile(id, { place: false })).blob,
    );
    expect(forAi.info?.location).toBeUndefined();
    expect(await placeOf(forAi.source.blob)).toBeUndefined();
    expect(await placeOf(forAi.assets.get('placed-picture'))).toBeUndefined();
    // The window's own pictures stay as they were.
    expect(await placeOf(assetBlob('placed-picture'))).toBeDefined();
  });
});
