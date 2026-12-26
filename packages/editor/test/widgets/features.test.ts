import {
  FEATURES,
  type LensBy,
  type PhotoDocument,
  standByGathered,
} from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

/** What the photos of these tests are found to need: 1°, 20 and 10 as sliders. */
const finding = vi.hoisted(() => ({ problem: null as string | null }));
vi.mock('../../src/features/straighten/model/find-lines', () => ({
  findPerspective: async (
    _photoId: string,
    by: Exclude<LensBy, 'level'>,
    { draft, lens }: { draft: PhotoDocument; lens: string },
  ) => {
    if (finding.problem) return { problem: finding.problem };
    const upright = { turn: Math.PI / 180, kv: 0.12, kh: 0 };
    const full = { ...upright, kh: 0.06 };
    const size = { width: 10, height: 10 };
    return {
      found: standByGathered(draft, { upright, full }, by, size, lens),
    };
  },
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

  it('straightens a photo with a lens correction, as sliders and in one undo', async () => {
    const lens = 'layer:lens-correction';
    usePhotoStore.getState().addPhotos([photo('wall')]);
    const id = await runFeature('wall', lens, { values: { upright: 'full' } });
    const [step] = now('wall')?.steps ?? [];
    expect(step.id).toBe(id);
    expect(step.values).toMatchObject({
      rotate: 1,
      vertical: 20,
      horizontal: 10,
      constrain: true,
    });
    expect(step.values.upright ?? 'off').toBe('off');
    expect(usePhotoStore.getState().undoStack.wall).toHaveLength(1);

    finding.problem = 'apart';
    usePhotoStore.getState().addPhotos([photo('street')]);
    await expect(
      runFeature('street', lens, { values: { upright: 'auto' } }),
    ).rejects.toThrow('stand all of its walls up');
    expect(now('street')?.steps).toEqual([]);
    await runFeature('street', lens, {
      values: { upright: 'auto', vignette: 10 },
    });
    expect(now('street')?.steps[0].values).toMatchObject({ vignette: 10 });
    expect(now('street')?.steps[0].values.upright ?? 'off').toBe('off');
    finding.problem = null;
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
