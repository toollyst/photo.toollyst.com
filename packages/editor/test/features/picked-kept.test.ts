import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { selectOne, usePicked } = await import('../../src/features/edit-steps');
const { runFeature } = await import('../../src/widgets/features');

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
const shape = (id: string) =>
  String(runFeature(id, 'layer:shape', { values: { shape: 'rect' } }));
const show = (id: string) => usePhotoStore.getState().openPhoto(id);
const picked = () => {
  const { photoId, ids } = usePicked.getState();
  return { photoId, ids };
};

describe('things picked together, going from photo to photo', () => {
  let both: string[];
  beforeEach(() => {
    usePicked.getState().clear();
    usePhotoStore.setState({ photos: {}, order: [], tabs: [], activeId: null });
    usePhotoStore.getState().addPhotos([photo('a'), photo('b')]);
    show('a');
    both = [shape('a'), shape('a')];
    usePicked.getState().pick('a', both);
  });

  it('stay the photo’s own, whatever is picked on another', () => {
    show('b');
    const others = [shape('b'), shape('b')];
    usePicked.getState().pick('b', others);
    show('a');
    expect(picked()).toEqual({ photoId: 'a', ids: both });
    show('b');
    expect(picked()).toEqual({ photoId: 'b', ids: others });
    selectOne('b', { kind: 'output' });
    show('a');
    expect(picked()).toEqual({ photoId: 'a', ids: both });
  });

  it('are let go for good where they were', () => {
    show('b');
    show('a');
    selectOne('a', { kind: 'output' });
    show('b');
    show('a');
    expect(picked().ids).toEqual([]);
  });

  it('go where an agent took one away, or selected something else', () => {
    show('b');
    selectOne('b', { kind: 'output' });
    const { edit, select } = usePhotoStore.getState();
    edit('a', (now) => ({
      label: 'Remove',
      steps: now.steps.filter(({ id }) => id !== both[0]),
      selection: now.selection,
      result: undefined,
    }));
    show('a');
    expect(picked().ids).toEqual([]);

    usePicked.getState().pick('a', [both[1], shape('a')]);
    show('b');
    selectOne('b', { kind: 'output' });
    select('a', { kind: 'output' });
    show('a');
    expect(picked().ids).toEqual([]);
  });
});
