import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LayerRenderer } from '../../src/layers/define';
import { renderers } from '../../src/layers/renderers';
import { frameOf } from '../../src/render/frames';
import type { StepJob, WorkerMessage } from '../../src/render/protocol';
import { run } from '../../src/render/run';
import { pictureTaken } from '../../src/render/screen/first-picture';
import {
  type PhotoState,
  photos,
  replaceRuns,
  STALE,
} from '../../src/render/state';

/*
 * Edits one after another (layers an agent adds) replace each other's runs
 * in the middle of a step. The run that ends tells the window of every step
 * of the photo, those a run before it finished drawing too: the window takes
 * a step it isn't told of for one that couldn't be drawn (S-12).
 */

class StandInBitmap {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  close() {}
}

const settle = () => new Promise((done) => setTimeout(done, 0));

const drawn = { ...renderers };
/** The layers being drawn: each finishes, or fails with a reason, when the test says. */
let drawing: { kind: string; finish: (why?: string) => void }[];
/** Lets every layer of a kind being drawn finish, or fail with `why`. */
const finish = (kind: string, why?: string) => {
  const now = drawing.filter((each) => each.kind === kind);
  drawing = drawing.filter((each) => each.kind !== kind);
  expect(now.length, `${kind} is being drawn`).toBeGreaterThan(0);
  for (const each of now) each.finish(why);
  return settle();
};

beforeEach(() => {
  vi.stubGlobal('ImageBitmap', StandInBitmap);
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
      getContext = () => new Proxy({}, { get: () => () => {} });
      convertToBlob = async () => new Blob([], { type: 'image/png' });
      transferToImageBitmap = () => new StandInBitmap(this.width, this.height);
    },
  );
  drawing = [];
  for (const kind of ['adjust', 'tone', 'mixer'] as const) {
    const held: LayerRenderer<never> = () =>
      new Promise((resolve, reject) => {
        drawing.push({
          kind,
          finish: (why) =>
            why
              ? reject(new Error(why))
              : resolve(new StandInBitmap(40, 40) as unknown as ImageBitmap),
        });
      });
    Object.assign(renderers, { [kind]: held });
  }
});

afterEach(() => {
  Object.assign(renderers, drawn);
  vi.unstubAllGlobals();
  photos.clear();
});

const step = (kind: string): StepJob => ({
  id: kind,
  enabled: true,
  layers: [{ id: `${kind}-layer`, kind, props: {} }],
});

/** An open photo, small enough to go without previews, and what the window is told of its last run. */
function opened(width = 40) {
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source: new StandInBitmap(width, 40),
    decoding: null,
    size: { width, height: 40 },
    proxy: null,
    previews: new Map(),
    previewing: new Map(),
    wake: null,
    revision: 0,
    jobs: [],
    chains: [],
    steps: new Map(),
    reports: new Map(),
    tell: null,
    computing: new Map(),
    final: null,
    output: null,
    queue: Promise.resolve(),
    replaced: new Set(),
    used: 0,
    dropped: false,
  } as unknown as PhotoState;
  photos.set('photo', photo);
  let told: WorkerMessage[] = [];
  return {
    photo,
    /** The worker's `run` message (`worker.ts`). */
    send(...kinds: string[]) {
      photo.revision += 1;
      const { revision } = photo;
      told = [];
      photo.wake?.();
      replaceRuns(photo);
      photo.queue = photo.queue
        .then(() =>
          run('photo', photo, revision, kinds.map(step), 0, (message) => {
            // The window hears its last run alone (`client.ts`).
            if ('revision' in message && message.revision === photo.revision) {
              told.push(message);
            }
          }),
        )
        .catch((error) => {
          if (error !== STALE) throw error;
        });
    },
    steps: () =>
      told.flatMap((message) =>
        message.type === 'step' ? [message.report] : [],
      ),
    ended: () => told.some(({ type }) => type === 'output'),
  };
}

describe('the steps of runs that replace each other', () => {
  it('are all told by the last run, each as soon as it is drawn', async () => {
    const { photo, send, steps, ended } = opened();
    send('adjust');
    await settle();
    send('adjust', 'tone');
    await settle();
    send('adjust', 'tone', 'mixer');
    await settle();
    const ids = () => steps().map(({ stepId }) => stepId);
    expect(ids()).toEqual([]);
    await finish('adjust');
    expect(ids()).toEqual(['adjust']);
    await finish('tone');
    expect(ids()).toEqual(['adjust', 'tone']);
    await finish('mixer');
    await photo.queue;
    expect(ids()).toEqual(['adjust', 'tone', 'mixer']);
    expect(ended()).toBe(true);
  });

  it('are told with what couldn’t be drawn', async () => {
    const { photo, send, steps } = opened();
    send('adjust');
    await settle();
    send('adjust', 'tone');
    await settle();
    send('adjust', 'tone', 'mixer');
    await settle();
    await finish('adjust', 'It could not be drawn.');
    await finish('tone');
    await finish('mixer');
    await photo.queue;
    expect(steps().map(({ stepId, failed }) => [stepId, failed])).toEqual([
      ['adjust', [{ stepId: 'adjust', why: 'It could not be drawn.' }]],
      ['tone', undefined],
      ['mixer', undefined],
    ]);
  });

  it('are told by the run when a frame drew them first', async () => {
    // Large enough to go with previews: they come before the full size.
    const { photo, send, steps } = opened(4000);
    photo.asked = false;
    send('adjust');
    await settle();
    await finish('adjust');
    await finish('adjust');
    await photo.queue;
    send('tone', 'adjust');
    await settle();
    // Its full size asked for while the run is still at its previews.
    const frame = frameOf(photo, 'adjust');
    await settle();
    await finish('tone');
    await finish('adjust');
    await Promise.all([photo.queue, frame]);
    expect(steps().map(({ stepId }) => stepId)).toEqual(['tone', 'adjust']);
  });
});

describe('the first picture of an edit of a large photo', () => {
  /** A photo twice as large as its smaller copy, its layers drawn at once, each time noted. */
  function large() {
    const sizes: number[] = [];
    Object.assign(renderers, {
      adjust: (input: ImageBitmap) => {
        sizes.push(input.width);
        return new StandInBitmap(input.width, input.height);
      },
    });
    return { ...opened(4096), sizes };
  }
  const later = (ms: number) => new Promise((done) => setTimeout(done, ms));

  it('is waited for until the window takes it, and only then drawn at full size, on a photo just opened too', async () => {
    const { photo, send, sizes } = large();
    send('adjust');
    await later(60);
    expect(sizes).toEqual([2048]);
    pictureTaken(photo);
    await photo.queue;
    expect(sizes).toEqual([2048, 4096]);
  });

  it('is not waited for long when no window takes it, nor again until one does', async () => {
    const { photo, send, sizes } = large();
    const again = () => {
      sizes.length = 0;
      photo.steps.clear();
      photo.previews.clear();
      photo.output = null;
      send('adjust');
    };
    send('adjust');
    await later(60);
    expect(sizes).toEqual([2048]);
    await photo.queue;
    expect(sizes).toEqual([2048, 4096]);
    again();
    await later(60);
    expect(sizes).toEqual([2048, 4096]);
    pictureTaken(photo);
    again();
    await later(60);
    expect(sizes).toEqual([2048]);
    await photo.queue;
  });

  it('is let go of for a newer edit at once', async () => {
    const { photo, send, sizes } = large();
    pictureTaken(photo);
    send('adjust');
    await later(40);
    photo.reports.clear();
    send();
    await photo.queue;
    expect(sizes).toEqual([2048]);
  });
});
