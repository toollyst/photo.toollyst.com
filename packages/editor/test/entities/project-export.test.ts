import { insertStep, stepRefs } from '@photo/doc';
import { layerSchema, layerSpecs } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it, vi } from 'vitest';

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
