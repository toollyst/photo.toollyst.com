import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * A value dragged on a photo too slow to draw at every move: the picture
 * follows with the latest value each time one is done, never with every
 * value on the way, and never waits long for a slow layer.
 */

type Handlers = {
  onPreview: (report: {
    stepId: string;
    chain: string;
    width: number;
    height: number;
  }) => void;
};
type Run = {
  /** The dragged value it was sent with. */
  x: number;
  settle: number;
  show: () => void;
  finish: (result: 'done' | 'stale') => void;
};
const runs: Run[] = [];

vi.mock('@photo/engine', async (original) => ({
  ...(await original<typeof import('@photo/engine')>()),
  renderEngine: {
    open: async () => ({}),
    close: () => {},
    flush: () => {},
    asset: () => {},
    run: (
      _photoId: string,
      steps: { id: string; layers: { props: { x?: number } }[] }[],
      { onPreview }: Handlers,
      { settle }: { settle: number },
    ) =>
      new Promise((resolve) => {
        const [step] = steps;
        const x = step.layers[0].props.x as number;
        // As the engine: a newer run ends the one before it.
        runs.at(-1)?.finish('stale');
        runs.push({
          x,
          settle,
          show: () =>
            onPreview({
              stepId: step.id,
              chain: `x${x}`,
              width: 10,
              height: 10,
            }),
          finish: resolve,
        });
      }),
  },
}));

const { usePhotoStore } = await import('../../src/entities/photo');

const store = () => usePhotoStore.getState();
const previewed = () => store().results.p?.previews?.flare?.chain;
/** A move of the drag. */
const move = (x: number) =>
  store().editStepProps('p', 'flare', [['layer.x', x]]);
/** Moves one after another, 8 ms apart (a 120 Hz screen). */
async function drag(from: number, to: number) {
  for (let x = from; x <= to; x++) {
    move(x);
    await vi.advanceTimersByTimeAsync(8);
  }
}

beforeEach(async () => {
  vi.useFakeTimers();
  runs.length = 0;
  store().addPhotos([
    {
      id: 'p',
      name: 'p.png',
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
      steps: [
        { id: 'flare', toolId: 'layer:lens-flare', values: {}, enabled: true },
      ],
      groups: {},
      selection: { kind: 'step', stepId: 'flare' },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
  await vi.advanceTimersByTimeAsync(100);
  runs.at(-1)?.finish('stale');
  runs.length = 0;
});

afterEach(() => {
  store().removePhoto('p');
  vi.useRealTimers();
});

describe('a value dragged on a slow photo', () => {
  it('is drawn once a picture is done, with the latest one', async () => {
    await drag(1, 40);
    // One at work, however many moves came after it.
    expect(runs).toHaveLength(1);
    expect(runs[0].x).toBeLessThan(5);
    runs[0].show();
    expect(previewed()).toBe(`x${runs[0].x}`);
    await drag(41, 50);
    expect(runs).toHaveLength(2);
    expect(runs[1].x).toBeGreaterThanOrEqual(40);
    // Let go: the last value is drawn, whatever came between.
    runs[1].show();
    await vi.advanceTimersByTimeAsync(50);
    expect(runs).toHaveLength(3);
    expect(runs[2].x).toBe(50);
    runs[2].show();
    await vi.advanceTimersByTimeAsync(2000);
    expect(runs).toHaveLength(3);
    expect(previewed()).toBe('x50');
  });

  it('doesn’t wait for a layer that takes long, nor holds what isn’t dragged', async () => {
    await drag(1, 3);
    expect(runs).toHaveLength(1);
    move(4);
    await vi.advanceTimersByTimeAsync(1600);
    expect(runs.at(-1)?.x).toBe(4);
    const before = runs.length;
    move(5);
    await vi.advanceTimersByTimeAsync(100);
    expect(runs).toHaveLength(before);
    // An undo is drawn right away.
    store().undo('p');
    await vi.advanceTimersByTimeAsync(20);
    expect(runs).toHaveLength(before + 1);
    expect(runs.at(-1)?.settle).toBe(0);
  });

  it('under a step that runs a model waits for the hand to stop, then is drawn once', async () => {
    const cutout = {
      id: 'cut',
      toolId: 'layer:cutout',
      values: {},
      enabled: true,
    };
    const over = (enabled: boolean) =>
      store().edit('p', (photo) => ({
        label: 'Cut out',
        steps: [photo.steps[0], { ...cutout, enabled }],
        selection: photo.selection,
        result: undefined,
      }));
    over(true);
    await vi.advanceTimersByTimeAsync(20);
    runs.at(-1)?.finish('stale');
    runs.length = 0;
    // Near a second of moves: no model started, though it shows it is at work.
    await drag(1, 100);
    expect(runs).toHaveLength(0);
    expect(store().computing.p).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ x: 100, settle: 0 });
    runs[0].finish('stale');
    // Hidden, it runs nothing: the picture follows again.
    over(false);
    await vi.advanceTimersByTimeAsync(20);
    runs.length = 0;
    await drag(1, 5);
    expect(runs.length).toBeGreaterThan(0);
  });
});
