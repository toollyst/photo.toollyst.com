import { type Edit, editStepProps } from '@photo/doc';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Photo } from '../../src/entities/photo/model/types';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));
vi.mock('@photo/engine', async (actual) => ({
  ...(await actual<typeof import('@photo/engine')>()),
  renderEngine: { asset: () => {} },
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { inDrag } = await import('../../src/entities/photo/model/drag');

const photo = (id: string): Photo => ({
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
  selection: { kind: 'output' },
  createdAt: 0,
  updatedAt: 0,
});

let made = 0;
/** Adds a fill layer, so every call changes the photo. */
const addFill =
  (extra: Partial<Edit> = {}) =>
  (current: Photo): Edit => ({
    label: 'Add Fill',
    steps: [
      ...current.steps,
      {
        id: `fill-${++made}`,
        toolId: 'layer:fill',
        values: {},
        enabled: true,
      },
    ],
    selection: current.selection,
    result: undefined,
    ...extra,
  });

const undoCount = (photoId: string) =>
  usePhotoStore.getState().undoStack[photoId]?.length ?? 0;

let opened = 0;
const fresh = () => {
  const photoId = `undo-${++opened}`;
  usePhotoStore.getState().addPhotos([photo(photoId)], { open: false });
  return photoId;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-23T00:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** A photo with one shape, and a hand's move of a value of it. */
const withShape = () => {
  const photoId = fresh();
  usePhotoStore.getState().edit(photoId, addFill());
  const stepId = usePhotoStore.getState().photos[photoId].steps[0].id;
  const set = (path: string, value: unknown) =>
    usePhotoStore
      .getState()
      .edit(photoId, (now) => editStepProps(now, stepId, [[path, value]]));
  const value = (name: string) =>
    usePhotoStore
      .getState()
      .photos[photoId].steps.find((step) => step.id === stepId)?.values[name];
  return { photoId, set, value };
};

const history = (photoId: string) => {
  const { undoStack, redoStack } = usePhotoStore.getState();
  return { undo: undoStack[photoId] ?? [], redo: redoStack[photoId] ?? [] };
};

describe('a drag on the photo', () => {
  it('is one undo however long it rests, and the next another', () => {
    const { photoId, set, value } = withShape();
    const from = undoCount(photoId);
    const one = usePhotoStore.getState().startDrag(photoId);
    inDrag(one, () => set('layer.opacity', 90));
    vi.advanceTimersByTime(2500);
    inDrag(one, () => set('layer.opacity', 80));
    expect(undoCount(photoId)).toBe(from + 1);
    vi.advanceTimersByTime(200);
    const two = usePhotoStore.getState().startDrag(photoId);
    inDrag(two, () => set('layer.opacity', 70));
    expect(undoCount(photoId)).toBe(from + 2);
    usePhotoStore.getState().undo(photoId);
    expect(value('opacity')).toBe(80);
  });

  it('taken back leaves the photo and its history as they were', () => {
    const { photoId, set, value } = withShape();
    set('layer.opacity', 60);
    usePhotoStore.getState().undo(photoId);
    const before = history(photoId);
    const opacity = value('opacity');
    expect(before.redo).toHaveLength(1);
    const drag = usePhotoStore.getState().startDrag(photoId);
    inDrag(drag, () => set('layer.opacity', 90));
    inDrag(drag, () => set('layer.opacity', 80));
    expect(history(photoId).redo).toHaveLength(0);
    usePhotoStore.getState().takeBack(drag);
    expect(value('opacity')).toBe(opacity);
    expect(history(photoId)).toEqual(before);
  });

  it('taken back keeps what an agent changed meanwhile, with its own undo', () => {
    const { photoId, set, value } = withShape();
    const from = undoCount(photoId);
    const drag = usePhotoStore.getState().startDrag(photoId);
    inDrag(drag, () => set('layer.opacity', 90));
    set('layer.color', '#112233');
    usePhotoStore.getState().edit(photoId, addFill());
    inDrag(drag, () => set('layer.opacity', 80));
    usePhotoStore.getState().takeBack(drag);
    expect(value('opacity')).toBeUndefined();
    expect(value('color')).toBe('#112233');
    expect(usePhotoStore.getState().photos[photoId].steps).toHaveLength(2);
    expect(undoCount(photoId)).toBe(from + 2);
    usePhotoStore.getState().undo(photoId);
    usePhotoStore.getState().undo(photoId);
    expect(value('color')).toBeUndefined();
    expect(value('opacity')).toBeUndefined();
  });

  it('that changed nothing has nothing to take back', () => {
    const { photoId } = withShape();
    const before = history(photoId);
    usePhotoStore
      .getState()
      .takeBack(usePhotoStore.getState().startDrag(photoId));
    expect(history(photoId)).toEqual(before);
  });
});
