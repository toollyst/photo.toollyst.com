import { insertStep } from '@photo/doc';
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

const { usePhotoStore, projectFile, unpackProject, addAsset } = await import(
  '../../src/entities/photo'
);

const blank = (id: string) => ({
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
});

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
