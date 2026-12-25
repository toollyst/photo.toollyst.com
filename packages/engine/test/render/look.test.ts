import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LayerRenderer } from '../../src/layers/define';
import { renderers } from '../../src/layers/renderers';
import { lookOf } from '../../src/render/look';
import type { StepJob } from '../../src/render/protocol';
import { run } from '../../src/render/run';
import { type PhotoState, photos, STALE } from '../../src/render/state';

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
});
