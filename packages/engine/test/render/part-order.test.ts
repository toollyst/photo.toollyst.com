import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LayerRenderer } from '../../src/layers/define';
import { renderers } from '../../src/layers/renderers';
import type {
  PartReport,
  SeenPart,
  StepJob,
  WorkerMessage,
} from '../../src/render/protocol';
import { run } from '../../src/render/run';
import { cameMore, noteSeen } from '../../src/render/screen/screen';
import {
  type PhotoState,
  photos,
  replaceRuns,
  STALE,
} from '../../src/render/state';

/*
 * What a run draws of a photo seen at 100 % before its full size, and in
 * what order: on a dense screen the middle, then what is round it (S-26).
 */

class StandInBitmap {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  close() {}
}

const later = (ms = 0) => new Promise((done) => setTimeout(done, ms));
const drawn = { ...renderers };
/** Every layer drawn: its kind, and how large what it was drawn on is. */
let drawings: string[] = [];

beforeEach(() => {
  drawings = [];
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
  for (const kind of ['adjust', 'sharpen', 'grain'] as const) {
    const draw: LayerRenderer<never> = async (input) => {
      const { width, height } = input;
      drawings.push(`${kind} ${width}x${height}`);
      return new StandInBitmap(width, height) as unknown as ImageBitmap;
    };
    Object.assign(renderers, { [kind]: draw });
  }
});

afterEach(async () => {
  // A run a test left waiting for the hand ends while there is a canvas.
  for (const photo of photos.values()) {
    photo.dropped = true;
    photo.wake?.();
    replaceRuns(photo);
    await photo.queue;
  }
  await later(5);
  Object.assign(renderers, drawn);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  photos.clear();
});

const PHOTO = { width: 6000, height: 4000 };
/** A stage of 1000 × 800 CSS pixels, of two of the screen's each. */
const ROOM = { width: 1000, height: 800 };
const seenAt = (x: number, y: number, ratio = 2): SeenPart => ({
  key: 'adjust',
  rect: {
    x: x / PHOTO.width,
    y: y / PHOTO.height,
    width: (ROOM.width * ratio) / PHOTO.width,
    height: (ROOM.height * ratio) / PHOTO.height,
  },
  room: ROOM,
  shows: null,
});

const step = (kind: string, props: Record<string, unknown>): StepJob => ({
  id: kind,
  enabled: true,
  layers: [{ id: `${kind}-layer`, kind, props }],
});
/** As the photo's own layers lie: sharpening under the light. */
const steps = (exposure: number, amount: number) => [
  step('sharpen', { amount }),
  step('adjust', { exposure }),
];

function opened() {
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source: new StandInBitmap(PHOTO.width, PHOTO.height),
    decoding: null,
    size: PHOTO,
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
  const told: WorkerMessage[] = [];
  /** Called as each part is told. */
  const heard = { part: () => {} };
  return {
    photo,
    told,
    heard,
    parts: () =>
      told.flatMap((message) =>
        message.type === 'part' ? [message.report] : [],
      ),
    /** The worker's `run` message (`worker.ts`). */
    send(jobs: StepJob[], settle = 0) {
      photo.revision += 1;
      const { revision } = photo;
      photo.wake?.();
      replaceRuns(photo);
      photo.queue = photo.queue
        .then(() =>
          run('photo', photo, revision, jobs, settle, (message) => {
            if ('revision' in message && message.revision === photo.revision) {
              told.push(message);
              if (message.type === 'part') heard.part();
            }
          }),
        )
        .catch((error) => {
          if (error !== STALE) throw error;
        });
      return photo.queue;
    },
    /** Waits until so many of these were told. */
    came: (type: WorkerMessage['type'], count = 1) =>
      vi.waitFor(() =>
        expect(
          told.filter((message) => message.type === type).length,
        ).toBeGreaterThanOrEqual(count),
      ),
    /** The window says what it shows there now: what it was last told of, or this. */
    shows(chain = photo.chains.at(-1) ?? 'source', at = seenAt(700, 500)) {
      noteSeen(photo, { ...at, shows: chain });
    },
  };
}

const sizeOf = ({ width, height }: PartReport) => `${width}x${height}`;
const isMiddle = (part: PartReport) => sizeOf(part) === '1000x800';

describe('what a dense screen shows at 100 % while a value is dragged', () => {
  it('has its middle first, and the rest in pieces once the hand rests', async () => {
    const { photo, send, shows, parts, told, came } = opened();
    await send(steps(10, 20));
    shows();
    await later(5);
    told.length = 0;
    drawings = [];
    const done = send(steps(10, 21), 5000);
    await came('part');
    await later(20);
    expect(parts().map(sizeOf)).toEqual(['1000x800']);
    expect(parts()[0]).toMatchObject({
      x: 1200,
      y: 900,
      piece: {
        of: { x: 700, y: 500, width: 2000, height: 1600 },
        last: false,
      },
    });
    photo.wake?.();
    await done;
    expect(parts().map(sizeOf)).toEqual([
      '1000x800',
      '2000x400',
      '2000x400',
      '500x800',
      '500x800',
    ]);
    expect(parts().map(({ piece }) => piece?.last)).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
    // Then the smaller copy, and the full size, as ever.
    expect(drawings.slice(10)).toEqual([
      'sharpen 2048x1365',
      'adjust 2048x1365',
      'sharpen 6000x4000',
      'adjust 6000x4000',
    ]);
  });

  it('is one picture on a screen whose pixels are the CSS ones', async () => {
    const { send, shows, parts, told } = opened();
    await send(steps(10, 20));
    shows(undefined, seenAt(700.4, 500, 1));
    await later(5);
    told.length = 0;
    await send(steps(10, 21), 10);
    expect(parts().map(sizeOf)).toEqual(['1001x800']);
    expect(parts()[0].piece).toBeUndefined();
  });

  it('is drawn round a picture that is the same but for the finest in it, else the copy', async () => {
    const { send, shows, parts, told, came } = opened();
    await send(steps(10, 20));
    shows();
    await later(5);
    // Sharpening let go and exposure taken, before the full size is there.
    void send(steps(10, 21), 5000);
    await came('part');
    expect(parts().map(isMiddle)).toEqual([true]);
    told.length = 0;
    void send(steps(12, 21), 5000);
    await came('preview');
    expect(parts()).toEqual([]);
    // The other way round: the stage hasn't drawn the new exposure yet.
    told.length = 0;
    void send(steps(12, 22), 5000);
    await came('preview');
    expect(parts()).toEqual([]);
    // It has.
    shows();
    told.length = 0;
    void send(steps(12, 23), 5000);
    await came('part');
    expect(parts().map(isMiddle)).toEqual([true]);
  });

  it('is drawn round the photo as it was opened when the first value is dragged', async () => {
    const { send, shows, parts, came } = opened();
    shows('source');
    void send(
      [step('sharpen', { amount: 5 }), step('adjust', { exposure: 0 })].map(
        (each) => ({ ...each, enabled: each.id === 'sharpen' }),
      ),
      5000,
    );
    await came('part');
    expect(parts().map(isMiddle)).toEqual([true]);
  });

  it('stops at a piece for the next value, and begins with its middle', async () => {
    const { send, shows, parts, told, heard, came } = opened();
    await send(steps(10, 20));
    shows();
    await later(5);
    told.length = 0;
    heard.part = () => {
      if (parts().length === 3) void send(steps(10, 22), 5000);
    };
    void send(steps(10, 21), 0);
    await came('part', 4);
    await later(20);
    expect(parts().map(sizeOf)).toEqual([
      '1000x800',
      '2000x400',
      '2000x400',
      '1000x800',
    ]);
    expect(parts()[3].chain).not.toBe(parts()[2].chain);
  });

  it('follows the view: its middle and the rest there, without a wait', async () => {
    const { photo, send, shows, parts, told, came } = opened();
    await send(steps(10, 20));
    shows();
    await later(5);
    void send(steps(10, 21), 5000);
    await came('part');
    told.length = 0;
    shows(undefined, seenAt(900, 500));
    await came('part', 5);
    const boxes = parts().map(({ piece }) => piece?.of.x);
    expect(boxes).toEqual([900, 900, 900, 900, 900]);
    expect(parts().at(-1)?.piece?.last).toBe(true);
    // Drawn already, the run doesn't again once it goes on.
    photo.wake?.();
    await photo.queue;
    expect(parts()).toHaveLength(5);
  });

  it('is all there before the full size begins, for a step the stage had no picture of too', async () => {
    const { photo, send, told, shows, came } = opened();
    await send(steps(10, 20));
    // A layer more: the stage shows the one under it, which is done.
    shows();
    await later(5);
    told.length = 0;
    drawings = [];
    const more = [...steps(10, 20), step('grain', { amount: 10 })];
    const done = send(more, 5000);
    await came('preview');
    // Its copy came: the stage goes on to that step, and has the picture
    // under it until then. The wait for the hand is over just after.
    await later(5);
    noteSeen(photo, {
      ...seenAt(700, 500),
      key: 'grain',
      shows: photo.chains[1],
    });
    photo.wake?.();
    await done;
    const grained = drawings.filter((each) => each.startsWith('grain'));
    expect(grained[0]).toBe('grain 2048x1365');
    expect(grained.at(-1)).toBe('grain 6000x4000');
    expect(grained.length).toBeGreaterThanOrEqual(7);
  });

  it('is all of it at once for a value that is quick', async () => {
    // However busy the machine is, nothing here takes long.
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    const { send, shows, parts, told, came } = opened();
    await send(steps(10, 20));
    for (const amount of [21, 22, 23]) {
      shows();
      await later(5);
      told.length = 0;
      void send(steps(10, amount), 5000);
      await came('part');
      expect(parts().map(isMiddle)).toEqual([true]);
    }
    shows();
    told.length = 0;
    void send(steps(10, 24), 5000);
    await came('part');
    expect(parts().map(sizeOf)).toEqual(['2000x1600']);
    expect(parts()[0].piece).toBeUndefined();
  });

  it('is drawn again as more of a long layer comes, what is round the middle to its end each time', async () => {
    const { photo, send, shows, parts, told, heard, came } = opened();
    await send(steps(10, 20));
    shows();
    await later(5);
    void send(steps(10, 21), 5000);
    await came('part');
    told.length = 0;
    const tile = { x: 900, y: 600, width: 512, height: 512 };
    // Another tile comes while what is round the middle is drawn.
    heard.part = () => {
      if (parts().length === 2) cameMore(photo, tile);
    };
    cameMore(photo, tile);
    await came('part', 10);
    expect(parts().map(isMiddle)).toEqual(
      Array.from({ length: 10 }, (_, i) => i % 5 === 0),
    );
    expect(parts().filter(({ piece }) => piece?.last)).toHaveLength(2);
  });

  it('leaves out what is round the middle for a download that waits', async () => {
    const { photo, send, shows, parts, told, came } = opened();
    await send(steps(10, 20));
    shows();
    await later(5);
    told.length = 0;
    const done = send(steps(10, 21), 5000);
    await came('part');
    // The worker's `flush` message.
    photo.hurried = photo.revision;
    photo.wake?.();
    await done;
    expect(parts().map(isMiddle)).toEqual([true]);
  });
});
