import { toast } from '@photo/ui/components/toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

// The flows that ask the window (a model, paper.js, the worker): each test says how theirs ends.
const auto = vi.hoisted(() => vi.fn());
const match = vi.hoisted(() => vi.fn());
const bake = vi.hoisted(() => vi.fn());
vi.mock('../../src/features/sync-settings', async (original) => ({
  ...(await original<object>()),
  autoPhotoSettings: auto,
  matchTotalExposures: match,
}));
vi.mock('../../src/features/edit-steps', async (original) => ({
  ...(await original<object>()),
  bakeLayers: bake,
}));

const { pressFeature, runFeature } = await import('../../src/widgets/features');
const { usePhotoStore } = await import('../../src/entities/photo/model/store');

const photo = (id: string) => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 100,
    height: 100,
    type: 'image/png',
    size: 0,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' as const },
  createdAt: 0,
  updatedAt: 0,
});

/** What the person is told, each while it shows. */
let said: {
  id: string;
  type?: string;
  title: string;
  description?: string;
  actionProps?: { onClick: () => void };
}[];
let closed: string[];
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  said = [];
  closed = [];
  stop = toast[' subscribe'](({ action, options }) => {
    if (action === 'add') said.push(options);
    if (action === 'close') closed.push(options.id);
  });
  usePhotoStore.setState({ photos: {}, order: [], undoStack: {} });
  usePhotoStore.getState().addPhotos([photo('p')]);
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  auto.mockReset();
  bake.mockReset();
});

const brighten = () =>
  runFeature('p', 'layer:adjust', { values: { brightness: 20 } });

describe('pressing a feature', () => {
  it('says nothing when it did its work', async () => {
    runFeature('p', 'layer:shape', { values: { shape: 'rect' } });
    await pressFeature('p', 'to-path');
    auto.mockImplementation(async () => {
      brighten();
      return [{ photoId: 'p', values: {}, changed: true }];
    });
    expect(await pressFeature('p', 'auto-settings')).toBe(true);
    expect(said.filter(({ title }) => title === 'Auto')).toEqual([]);
  });

  it('says there was nothing to do, by the feature’s name', async () => {
    // Nothing lies off the canvas.
    brighten();
    expect(await pressFeature('p', 'reveal-all')).toBe(false);
    expect(said).toMatchObject([
      { title: 'Reveal all', description: 'There was nothing to change.' },
    ]);
  });

  it('knows nothing changed from a flow that says what it found', async () => {
    auto.mockResolvedValue([{ photoId: 'p', values: {}, changed: false }]);
    expect(await pressFeature('p', 'auto-settings')).toBe(false);
    expect(said).toHaveLength(1);
    expect(said[0].description).toBe('There was nothing to change.');
  });

  it('says what it needs first', async () => {
    runFeature('p', 'layer:shape', { values: { shape: 'rect' } });
    expect(await pressFeature('p', 'transform-again')).toBe(false);
    expect(said).toMatchObject([
      { description: 'Move, scale or turn something first.' },
    ]);
    said.length = 0;
    // Nothing picked together: the feature can't work on that.
    expect(await pressFeature('p', 'merge')).toBe(false);
    expect(said).toHaveLength(1);
    expect(said[0].description).toBe('It can’t work on what is selected.');
  });

  it('says it failed, and not in the words of the code', async () => {
    auto.mockRejectedValue(new Error('undefined is not a function'));
    expect(await pressFeature('p', 'auto-settings')).toBe(false);
    expect(said).toMatchObject([{ type: 'error', description: 'Try again.' }]);
  });

  it('says it is working when it takes a while, and stops saying it', async () => {
    let finish = () => {};
    auto.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => {
            brighten();
            resolve([]);
          };
        }),
    );
    const pressed = pressFeature('p', 'auto-settings');
    await vi.advanceTimersByTimeAsync(300);
    expect(said).toEqual([]);
    await vi.advanceTimersByTimeAsync(300);
    expect(said).toMatchObject([{ type: 'loading' }]);
    finish();
    expect(await pressed).toBe(true);
    expect(closed).toEqual([said[0].id]);
    expect(said).toHaveLength(1);
  });

  it('leaves it at what the flow said itself', async () => {
    bake.mockImplementation(async () => {
      toast.add({ title: 'Nothing to stamp' });
    });
    expect(await pressFeature('p', 'stamp')).toBe(false);
    expect(said.map(({ title }) => title)).toEqual(['Nothing to stamp']);
    said.length = 0;
    // Its own "working" too.
    bake.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(() => toast.add({ type: 'loading', title: 'Own' }), 400);
          setTimeout(() => {
            brighten();
            resolve();
          }, 2000);
        }),
    );
    const pressed = pressFeature('p', 'stamp');
    await vi.advanceTimersByTimeAsync(2000);
    expect(await pressed).toBe(true);
    expect(said.map(({ title }) => title)).toEqual(['Own']);
  });

  it('says how many other photos were matched, and takes back those not changed since', async () => {
    const { addPhotos } = usePhotoStore.getState();
    addPhotos([photo('q'), photo('r'), photo('s')]);
    const change = (id: string, brightness: number) =>
      runFeature(id, 'layer:adjust', { values: { brightness } });
    match.mockImplementation(async (_from: string, to: string[]) =>
      to.map((photoId) => {
        // One is as bright already.
        if (photoId !== 's') change(photoId, 10);
        return { photoId, changed: photoId !== 's' };
      }),
    );
    const steps = (id: string) =>
      usePhotoStore
        .getState()
        .photos[id]?.steps.filter(({ toolId }) => toolId === 'layer:adjust')
        .length;
    expect(await pressFeature('p', 'match-exposure')).toBe(true);
    expect(said.map(({ title }) => title)).toEqual([
      'Matched the exposure of 2 photos',
    ]);
    expect(['q', 'r', 's'].map(steps)).toEqual([1, 1, 0]);
    change('r', 30);
    said[0].actionProps?.onClick();
    expect(['q', 'r', 's'].map(steps)).toEqual([0, 2, 0]);
    expect(said.at(-1)?.title).toBe(
      '1 photo was changed since, and stays as it is',
    );
  });
});
