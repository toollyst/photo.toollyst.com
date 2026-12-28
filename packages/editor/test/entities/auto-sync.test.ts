import { editStepProp, insertStep } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { runFeature } = await import('../../src/widgets/features');
const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { autoSync, setAutoSync } = await import(
  '../../src/entities/photo/model/auto-sync'
);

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
const adjustOf = (id: string) =>
  store().photos[id]?.steps.find((step) => step.toolId === 'layer:adjust');

/** Adjust's `prop` on photo `id` set as a slider drag sets it. */
const drag = (id: string, prop: string, value: number) =>
  store().edit(id, (now, others) => {
    const found = adjustOf(id);
    if (found) return editStepProp(now, found.id, `layer.${prop}`, value);
    const added = insertStep(now, {
      toolId: 'layer:adjust',
      index: 0,
      others,
    });
    return added;
  });

describe('auto sync', () => {
  it('is off until turned on, then carries each change of its photo to the others', () => {
    store().addPhotos([photo('lead'), photo('b'), photo('c')]);
    drag('lead', 'exposure', 0);
    expect(store().photos.b?.steps).toEqual([]);

    runFeature('lead', 'auto-sync', { on: true, to: ['b'] });
    expect(autoSync()).toEqual({ from: 'lead', to: ['b'] });
    drag('lead', 'contrast', 10);
    drag('lead', 'contrast', 30);
    expect(adjustOf('b')?.values.contrast).toBe(30);
    // Only the photos chosen.
    expect(store().photos.c?.steps).toEqual([]);
    // A drag is one undo there as here.
    expect(store().undoStack.b).toHaveLength(1);
    expect(store().undoStack.b?.[0].label).toBe('Auto sync from lead.png');

    // A change to another photo is its own.
    drag('b', 'exposure', 40);
    expect(adjustOf('lead')?.values.exposure).toBe(0);

    runFeature('lead', 'auto-sync', { on: false });
    expect(autoSync()).toBeNull();
    drag('lead', 'contrast', 50);
    expect(adjustOf('b')?.values.contrast).toBe(30);
  });

  it('from any of them goes to the others, and Undo and Redo take all along', () => {
    setAutoSync({ from: null });
    drag('c', 'exposure', 0);
    drag('c', 'temperature', 25);
    drag('b', 'temperature', -10);
    expect(adjustOf('lead')?.values.temperature).toBe(-10);
    expect(adjustOf('c')?.values.temperature).toBe(-10);
    const [lead, b] = ['lead', 'b'].map((id) => store().undoStack[id]?.length);
    store().undo('b');
    expect(adjustOf('b')?.values.temperature).toBe(25);
    expect(adjustOf('lead')?.values.temperature).toBe(25);
    expect(adjustOf('c')?.values.temperature).toBe(25);
    expect(store().undoStack.lead).toHaveLength((lead ?? 0) - 1);
    expect(store().undoStack.b).toHaveLength((b ?? 0) - 1);
    store().redo('b');
    for (const id of ['lead', 'b', 'c']) {
      expect(adjustOf(id)?.values.temperature).toBe(-10);
    }
    // From one it was carried to as well.
    store().undo('c');
    expect(adjustOf('b')?.values.temperature).toBe(25);
    expect(adjustOf('lead')?.values.temperature).toBe(25);
    store().redo('lead');
    expect(adjustOf('b')?.values.temperature).toBe(-10);
    expect(adjustOf('c')?.values.temperature).toBe(-10);
    // Something of its own done there since stays.
    setAutoSync(null);
    drag('c', 'contrast', 44);
    setAutoSync({ from: null });
    store().undo('b');
    expect(adjustOf('lead')?.values.temperature).toBe(25);
    expect(adjustOf('c')?.values).toMatchObject({
      temperature: -10,
      contrast: 44,
    });
    setAutoSync(null);
  });

  it('carries only the parts it is on for', () => {
    setAutoSync({ from: null, parts: ['tone'] });
    drag('c', 'contrast', -7);
    drag('c', 'temperature', 77);
    expect(adjustOf('b')?.values.contrast).toBe(-7);
    expect(adjustOf('b')?.values.temperature).not.toBe(77);
    setAutoSync(null);
  });

  it('turns off when its photo closes, or all but one', () => {
    runFeature('lead', 'auto-sync', { on: true });
    store().removePhoto('lead');
    expect(autoSync()).toBeNull();
    setAutoSync({ from: null });
    store().removePhoto('c');
    expect(autoSync()).toBeNull();
  });
});
