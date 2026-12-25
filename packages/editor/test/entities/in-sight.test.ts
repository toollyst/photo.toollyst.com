import { insertStep } from '@photo/doc';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { runFeature } = await import('../../src/widgets/features');
const { usePhotoStore } = await import('../../src/entities/photo/model/store');

/*
 * What is taken for the person comes from the photos they see open (S-13):
 * one closed in the strip, or here only because another photo takes its
 * colors, is still in the window, but nothing in sight would say so.
 */

const photo = (id: string) => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 10,
    height: 10,
    type: 'image/png',
    size: 0,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' as const },
  createdAt: 0,
  updatedAt: 0,
});

const store = () => usePhotoStore.getState();
const readBy = (id: string) => store().photos[id]?.steps[0]?.values.photos;

beforeEach(() => {
  for (const id of Object.keys(store().photos)) store().removePhoto(id);
  // Brought back for another photo's colors: first in the window, not open.
  store().addPhotos([photo('reference')], { open: false });
  store().addPhotos([photo('mine')]);
});

describe('the photos in sight', () => {
  it('are what a new layer reads, none when there is no other', () => {
    store().insertStep('mine', 'layer:match', 0);
    expect(readBy('mine')).toEqual([]);
    store().undo('mine');
    store().addPhotos([photo('beach')], { open: 'behind' });
    store().insertStep('mine', 'layer:match', 0);
    expect(readBy('mine')).toEqual(['beach']);
  });

  it('are not one closed in the strip', () => {
    store().addPhotos([photo('beach')], { open: 'behind' });
    store().closeTab('beach');
    store().insertStep('mine', 'layer:match', 0);
    expect(readBy('mine')).toEqual([]);
  });

  it('are whom Auto Sync carries to when no one is chosen', () => {
    store().addPhotos([photo('beach')], { open: 'behind' });
    runFeature('mine', 'auto-sync', { on: true });
    store().edit('mine', (now, others) =>
      insertStep(now, { toolId: 'layer:adjust', index: 0, others }),
    );
    store().editStepProp(
      'mine',
      store().photos.mine?.steps[0].id ?? '',
      'layer.exposure',
      20,
    );
    expect(store().photos.beach?.steps).toHaveLength(1);
    expect(store().photos.reference?.steps).toEqual([]);
    runFeature('mine', 'auto-sync', { on: false });
  });

  it('opened behind, one leaves the photo shown in front', () => {
    store().addPhotos([photo('beach')], { open: 'behind' });
    expect(store().activeId).toBe('mine');
    expect(store().tabs).toEqual(['mine', 'beach']);
  });
});
