import type { Edit, PhotoDocument } from '@photo/doc';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
const { liveForm } = await import('../../src/entities/photo/lib/live-form');

const fill = (id: string, opacity: number) => ({
  id,
  toolId: 'layer:fill',
  values: { opacity },
  enabled: true,
});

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
  steps: [fill('mine', 100)],
  groups: {},
  selection: { kind: 'output' },
  createdAt: 0,
  updatedAt: 0,
});

let opened = 0;
const open = () => {
  const photoId = `form-${++opened}`;
  usePhotoStore.getState().addPhotos([photo(photoId)], { open: false });
  return photoId;
};

const of = (photoId: string) =>
  usePhotoStore
    .getState()
    .photos[photoId].steps.map(({ id, values }) => [id, values.opacity]);

/** Takes `by` from what `mine` was when the form found it, as a drag does. */
const less =
  (by: number) =>
  (start: PhotoDocument): Edit => ({
    label: 'Less',
    steps: start.steps.map((step) =>
      step.id === 'mine'
        ? {
            ...step,
            values: {
              ...step.values,
              opacity: Number(step.values.opacity) - by,
            },
          }
        : step,
    ),
    selection: start.selection,
    result: undefined,
  });

const agentAdds = (photoId: string) =>
  usePhotoStore.getState().edit(photoId, (now) => ({
    label: 'Add',
    steps: [...now.steps, fill('agent', 30)],
    selection: now.selection,
    result: undefined,
  }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-23T00:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

it('is worked out from what it found, however long it takes, one undo', () => {
  const id = open();
  const set = liveForm(id, 'Less');
  for (const by of [10, 40, 25]) {
    set(less(by));
    vi.advanceTimersByTime(5000);
  }
  expect(of(id)).toEqual([['mine', 75]]);
  usePhotoStore.getState().undo(id);
  expect(of(id)).toEqual([['mine', 100]]);
});

it('keeps what an agent adds meanwhile, however many more moves come', () => {
  const id = open();
  const set = liveForm(id, 'Less');
  set(less(10));
  agentAdds(id);
  for (const by of [20, 30, 35]) {
    set(less(by));
    expect(of(id)).toEqual([
      ['mine', 100 - by],
      ['agent', 30],
    ]);
  }
});

it('begins again from the photo as it is once undone', () => {
  const id = open();
  const set = liveForm(id, 'Less');
  set(less(10));
  usePhotoStore.getState().undo(id);
  set(less(5));
  expect(of(id)).toEqual([['mine', 95]]);
  usePhotoStore.getState().undo(id);
  expect(of(id)).toEqual([['mine', 100]]);
});
