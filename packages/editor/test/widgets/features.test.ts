import { FEATURES } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { isRunnable, runFeature } = await import('../../src/widgets/features');
const { usePhotoStore } = await import('../../src/entities/photo/model/store');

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

const now = (id: string) => usePhotoStore.getState().photos[id];

describe('running a feature', () => {
  it('knows how to run every feature there is', () => {
    expect(FEATURES.filter((feature) => !isRunnable(feature.id))).toEqual([]);
  });

  it('puts a layer on, selects and lets go of an area, mirrors what is selected', () => {
    usePhotoStore.getState().addPhotos([photo('p')]);
    runFeature('p', 'layer:adjust', { values: { brightness: 20 } });
    expect(now('p')?.steps.map((step) => step.toolId)).toEqual([
      'layer:adjust',
    ]);
    expect(now('p')?.steps[0].values.brightness).toBe(20);

    runFeature('p', 'select-all');
    expect(now('p')?.area).toBeDefined();
    runFeature('p', 'deselect');
    expect(now('p')?.area).toBeUndefined();

    const id = runFeature('p', 'layer:shape', { values: { shape: 'rect' } });
    const before = now('p')?.steps.find((step) => step.id === id);
    runFeature('p', 'flip', { axis: 'horizontal' });
    const after = now('p')?.steps.find((step) => step.id === id);
    expect(after?.values.placement).not.toEqual(before?.values.placement);
  });

  // A row of the layers selects the layer, not the one thing on it.
  it('works on the one thing a selected layer holds', () => {
    usePhotoStore.getState().addPhotos([photo('row')]);
    const selectLayerOf = (id: unknown) => {
      const groupId = now('row')?.steps.find((step) => step.id === id)?.groupId;
      if (!groupId) throw new Error('on no layer');
      usePhotoStore.getState().select('row', { kind: 'group', groupId });
    };
    const shape = runFeature('row', 'layer:shape', {
      values: { shape: 'rect' },
    });
    selectLayerOf(shape);
    runFeature('row', 'to-path');
    const drawn = () =>
      now('row')?.steps.find((step) => step.toolId === 'layer:path');
    const path = drawn();
    expect(path).toBeDefined();
    selectLayerOf(path?.id);
    runFeature('row', 'add-anchor-points');
    expect(drawn()?.values.path).not.toEqual(path?.values.path);
  });

  it('says why when it can’t', () => {
    // Nothing picked together.
    expect(() => runFeature('p', 'merge')).toThrow();
    expect(() => runFeature('none', 'deselect')).toThrow('There is no photo');
  });
});
