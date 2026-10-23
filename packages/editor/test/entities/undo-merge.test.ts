import type { Edit } from '@photo/doc';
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

describe('undo entries', () => {
  it("merge a run's edits however far apart they are", () => {
    const photoId = fresh();
    const run = { key: 'run-1:0', mergeAnyTime: true as const };
    usePhotoStore.getState().edit(photoId, addFill(run));
    vi.advanceTimersByTime(2500);
    usePhotoStore.getState().edit(photoId, addFill(run));
    vi.advanceTimersByTime(60_000);
    usePhotoStore.getState().edit(photoId, addFill(run));
    expect(undoCount(photoId)).toBe(1);
    expect(usePhotoStore.getState().photos[photoId]?.steps).toHaveLength(3);
  });

  it('keep a slider key apart after a pause', () => {
    const photoId = fresh();
    usePhotoStore.getState().edit(photoId, addFill({ key: 'slider' }));
    vi.advanceTimersByTime(500);
    usePhotoStore.getState().edit(photoId, addFill({ key: 'slider' }));
    expect(undoCount(photoId)).toBe(1);
    vi.advanceTimersByTime(2000);
    usePhotoStore.getState().edit(photoId, addFill({ key: 'slider' }));
    expect(undoCount(photoId)).toBe(2);
  });

  it("split a run's edits when the person edits in between", () => {
    const photoId = fresh();
    const run = { key: 'run-2:0', mergeAnyTime: true as const };
    usePhotoStore.getState().edit(photoId, addFill(run));
    usePhotoStore.getState().edit(photoId, addFill());
    usePhotoStore.getState().edit(photoId, addFill(run));
    expect(undoCount(photoId)).toBe(3);
  });
});
