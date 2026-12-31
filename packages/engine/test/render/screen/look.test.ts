import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LayerRenderer } from '../../../src/layers/define';
import { renderers } from '../../../src/layers/renderers';
import { answered } from '../../../src/render/models/answering';
import { MODEL_NOT_ASKED } from '../../../src/render/models/kept-answer';
import type { StepJob } from '../../../src/render/protocol';
import { run } from '../../../src/render/run';
import { lookOf, pictureOf } from '../../../src/render/screen/look';
import { lookPart } from '../../../src/render/screen/part';
import { type PhotoState, photos, STALE } from '../../../src/render/state';

/*
 * A LUT or a profile looked at on the photo before it is put on (S-13): the
 * photo as other steps would make it, drawn from the first step that
 * differs, over what the run has; the run's own steps and results stay.
 */

class StandInBitmap {
  closed = false;
  constructor(
    readonly width: number,
    readonly height: number,
    /** What it was made of, layer by layer. */
    readonly made = 'photo',
  ) {}
  close() {
    this.closed = true;
  }
}

const drawn = { ...renderers };
/** The layers drawn, in order. */
let calls: string[] = [];
/** Held layers go on when the test says. */
let gate: Promise<void> | null = null;
let bitmaps: StandInBitmap[] = [];

beforeEach(() => {
  calls = [];
  bitmaps = [];
  gate = null;
  vi.stubGlobal('ImageBitmap', StandInBitmap);
  vi.stubGlobal('createImageBitmap', async (of: StandInBitmap) => {
    const copy = new StandInBitmap(of.width, of.height, of.made);
    bitmaps.push(copy);
    return copy;
  });
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      made = '';
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
      getContext = () =>
        new Proxy(
          {},
          {
            get: (_, name) =>
              name === 'drawImage'
                ? (from: StandInBitmap) => {
                    this.made = [this.made, from.made]
                      .filter(Boolean)
                      .join('+');
                  }
                : () => {},
          },
        );
      convertToBlob = async () => new Blob([], { type: 'image/png' });
      transferToImageBitmap = () => {
        const made = new StandInBitmap(this.width, this.height, this.made);
        bitmaps.push(made);
        return made;
      };
    },
  );
  for (const kind of ['adjust', 'lut', 'vignette', 'text'] as const) {
    const draw: LayerRenderer<never> = async (input, props) => {
      calls.push(kind);
      await gate;
      const from = input as unknown as StandInBitmap;
      const name = (props as { lut?: { asset: string } }).lut?.asset ?? '';
      const made = new StandInBitmap(
        from.width,
        from.height,
        `${from.made}>${kind}${name}`,
      );
      bitmaps.push(made);
      return made as unknown as ImageBitmap;
    };
    Object.assign(renderers, { [kind]: draw });
  }
});

afterEach(() => {
  Object.assign(renderers, drawn);
  vi.unstubAllGlobals();
  photos.clear();
});

const step = (kind: string, props = {}, board?: string): StepJob => ({
  id: board ? `${board}-${kind}` : kind,
  enabled: true,
  layers: [{ id: `${kind}-layer`, kind, props }],
  ...(board ? { board } : {}),
});
const lut = (name: string) => step('lut', { lut: { name, asset: name } });

async function opened(steps: StepJob[], width = 40) {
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
    revision: 1,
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
  await run('photo', photo, 1, steps, 0, () => {});
  calls = [];
  return photo;
}

const made = (bitmap: ImageBitmap) => (bitmap as unknown as StandInBitmap).made;

describe('the photo with other steps than it has', () => {
  it('is drawn from the step that differs, over what the run has', async () => {
    const photo = await opened([step('adjust'), lut('A'), step('vignette')]);
    const { jobs, chains, final } = photo;
    const look = await lookOf(photo, [
      step('adjust'),
      lut('B'),
      step('vignette'),
    ]);
    expect(made(look)).toBe('photo>adjust>lutB>vignette');
    expect(calls).toEqual(['lut', 'vignette']);
    // The run's own stays.
    expect(photo.jobs).toBe(jobs);
    expect(photo.chains).toBe(chains);
    expect(photo.final).toBe(final);
    expect(made(photo.final?.bitmap as ImageBitmap)).toBe(
      'photo>adjust>lutA>vignette',
    );
  });

  it('takes one put in and one taken out', async () => {
    const photo = await opened([step('adjust'), step('vignette')]);
    expect(
      made(await lookOf(photo, [step('adjust'), lut('B'), step('vignette')])),
    ).toBe('photo>adjust>lutB>vignette');
    expect(calls).toEqual(['lut', 'vignette']);
    calls = [];
    expect(made(await lookOf(photo, [step('adjust')]))).toBe('photo>adjust');
    // The run's picture as it is, a copy: the run keeps its own.
    expect(calls).toEqual([]);
    expect(photo.steps.get('adjust')?.bitmap).toMatchObject({ closed: false });
  });

  it('is at the preview’s size on a large photo', async () => {
    const photo = await opened([step('adjust')], 4000);
    const look = await lookOf(photo, [step('adjust'), lut('B')]);
    expect(look.width).toBe(2048);
    expect(calls).toEqual(['lut']);
  });

  it('draws a board whole, from what is under it', async () => {
    const photo = await opened([
      step('adjust'),
      step('text', {}, 'one'),
      { ...lut('A'), board: 'one' },
    ]);
    const look = await lookOf(photo, [
      step('adjust'),
      step('text', {}, 'one'),
      { ...lut('B'), board: 'one' },
    ]);
    expect(calls).toEqual(['text', 'lut']);
    expect(made(look)).toContain('lutB');
    expect(made(look)).toContain('photo>adjust');
  });

  it('stops when the photo runs again, its pictures let go', async () => {
    const photo = await opened([step('adjust')]);
    let go = () => {};
    gate = new Promise((resolve) => {
      go = resolve;
    });
    bitmaps = [];
    const look = lookOf(photo, [step('adjust'), lut('B'), step('vignette')]);
    await new Promise((done) => setTimeout(done, 0));
    photo.revision += 1;
    go();
    await expect(look).rejects.toBe(STALE);
    expect(calls).toEqual(['lut']);
    expect(bitmaps.every(({ closed }) => closed)).toBe(true);
  });

  it('stops at the next layer once no one waits for it', async () => {
    const photo = await opened([step('adjust')]);
    let go = () => {};
    gate = new Promise((resolve) => {
      go = resolve;
    });
    let waiting = true;
    const look = lookOf(photo, [step('adjust'), lut('B'), step('vignette')], {
      wanted: () => waiting,
    });
    await new Promise((done) => setTimeout(done, 0));
    waiting = false;
    go();
    await expect(look).rejects.toBe(STALE);
    expect(calls).toEqual(['lut']);
  });

  it('hears that no one waits for it, or that the photo runs again, between two layers that never pause', async () => {
    // Node empties one channel before it looks at anything else that came;
    // a browser takes them in turn. By timers it does, too.
    vi.stubGlobal('MessageChannel', undefined);
    vi.resetModules();
    const look = await import('../../../src/render/screen/look');
    const fresh = await import('../../../src/render/state');
    const drawing = await import('../../../src/layers/renderers');
    const busy: LayerRenderer<never> = async (input) => {
      calls.push('adjust');
      const until = performance.now() + 15;
      while (performance.now() < until);
      const { width, height } = input as unknown as StandInBitmap;
      return new StandInBitmap(width, height) as unknown as ImageBitmap;
    };
    Object.assign(drawing.renderers, { adjust: busy });
    const many = Array.from({ length: 12 }, (_, i) => ({
      ...step('adjust', { exposure: i + 1 }),
      id: `adjust-${i}`,
    }));
    for (const leave of ['left', 'run'] as const) {
      const photo = await opened([]);
      let wanted = true;
      setTimeout(() => {
        if (leave === 'left') wanted = false;
        else photo.revision += 1;
      }, 0);
      await expect(
        look.lookOf(photo, many, { wanted: () => wanted }),
      ).rejects.toBe(fresh.STALE);
      expect(calls.length, leave).toBeLessThan(4);
    }
  });

  it('is as large as the photo when it is to be', async () => {
    const photo = await opened([step('adjust')], 4000);
    const look = await lookOf(photo, [step('adjust'), lut('B')], {
      full: true,
    });
    expect(look.width).toBe(4000);
    expect(made(look)).toBe('photo>adjust>lutB');
  });

  it('fails as a whole where only a model could draw a layer, when none is to be asked', async () => {
    const photo = await opened([step('adjust')]);
    renderers.lut = (async (_input: ImageBitmap, _props: never, { asker }) =>
      answered(
        {
          kind: 'sky',
          item: 'sky',
          on: { width: 40, height: 40 },
          hash: async () => 'aa',
          missing: 'No sky model.',
        },
        asker,
        { read: async () => null, keep: () => {} },
        async () => {
          throw new Error('Asked.');
        },
      )) as LayerRenderer<never> as never;
    const steps = [step('adjust'), lut('B'), step('vignette')];
    await expect(lookOf(photo, steps, { keptOnly: true })).rejects.toThrow(
      MODEL_NOT_ASKED,
    );
    expect(calls).toEqual([]);
  });

  it('asks for the photo’s own picture and what is under the layers as it is then', async () => {
    const photo = await opened([step('adjust'), step('vignette')]);
    const mine = (job: StepJob): StepJob => ({ ...job, photoSide: true });
    const seen: string[] = [];
    renderers.vignette = (async (
      input: ImageBitmap,
      _props: never,
      { scene },
    ) => {
      await scene?.own(async (own) => {
        seen.push(made(own));
      });
      return input;
    }) as LayerRenderer<never> as never;
    // The photo's own side isn't the run's: drawn here, and read by the layer over it.
    const { bitmap } = await pictureOf(
      photo,
      [mine(lut('B')), step('adjust'), step('vignette')],
      { live: () => true, status: () => {} },
    );
    expect(seen).toEqual(['photo>lutB']);
    expect(made(bitmap)).toBe('photo>lutB>adjust');
    expect(
      bitmaps.filter(({ closed, made: of }) => !closed && of === 'photo>lutB'),
    ).toEqual([]);
  });

  it('is drawn where the screen is alone, in the photo’s own pixels', async () => {
    const photo = await opened([step('adjust'), step('vignette')], 4000);
    const seen = { x: 0.5, y: 0.25, width: 0.1, height: 0.5 };
    const part = await lookPart(photo, [step('adjust'), lut('B')], seen);
    expect(part).toMatchObject({
      x: 2000,
      width: 400,
      whole: { width: 4000 },
      picture: { width: 400 },
    });
    // The steps that are the photo's own as they are, whatever is on them.
    expect(calls).toEqual(['lut']);
    // One of its own under it is left out: from the photo itself.
    calls = [];
    await lookPart(photo, [step('vignette')], seen);
    expect(calls).toEqual(['vignette']);
  });

  it('is not, where a layer needs the whole picture, or the look is in its own pixels anyway', async () => {
    const seen = { x: 0, y: 0, width: 1, height: 1 };
    const large = await opened([step('adjust')], 4000);
    expect(
      await lookPart(large, [step('adjust'), step('blur')], seen),
    ).toBeNull();
    const small = await opened([step('adjust')], 400);
    expect(await lookPart(small, [step('adjust'), lut('B')], seen)).toBeNull();
    expect(calls).toEqual([]);
  });
});
