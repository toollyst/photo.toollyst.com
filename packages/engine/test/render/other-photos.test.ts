import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  forgetSpill,
  forgetStepSpill,
  isClosed,
  retire,
  setMemoryBudget,
  setScratch,
  trim,
} from '../../src/render/cache';
import {
  chainsOf,
  computeWith,
  keptPixels,
  otherPhotoFor,
  pixelsAt,
  shownPixels,
  stepWork,
} from '../../src/render/pipeline';
import type { StepJob } from '../../src/render/protocol';
import { openScratch } from '../../src/render/scratch';
import { previewAt, shownPreview } from '../../src/render/screen/previews';
import { sourceOf } from '../../src/render/sources';
import {
  changed,
  failureOf,
  NO_SETTINGS,
  OtherFailed,
  type PhotoState,
  photos,
  STALE,
  untilRead,
  Waiting,
  waitingOn,
} from '../../src/render/state';
import {
  pictureOf,
  type Surface,
  spillSurface,
  surfaceBytes,
} from '../../src/render/surface';
import { scratchFolder } from './scratch-folder';
import {
  bitsOf,
  floatsOfStand,
  openStand,
  type Stand,
  standCodec,
  standDevice,
  standSurface,
} from './stand-ins';

// Pictures on a stand-in device (Vitest has no GPU).
const gpu = vi.hoisted(() => ({ device: null as GPUDevice | null }));
vi.mock('../../src/render/gpu/device', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/device')>()),
  gpuDevice: async () => gpu.device,
}));
// A stand-in picture's rows read as the GPU's would be.
vi.mock('../../src/render/gpu/picture', async (actual) => ({
  ...(await actual<typeof import('../../src/render/gpu/picture')>()),
  floatsOf: async (
    _: GPUDevice,
    picture: Stand,
    box = { x: 0, y: 0, width: picture.width, height: picture.height },
  ) => {
    const out = new Float32Array(box.width * box.height * 4);
    for (let y = 0; y < box.height; y++) {
      const from = ((box.y + y) * picture.width + box.x) * 4;
      out.set(
        picture.floats.subarray(from, from + box.width * 4),
        y * box.width * 4,
      );
    }
    return out;
  },
}));
const { device } = standDevice();
gpu.device = device;

/*
 * RT-46: another photo a step reads (an image layer, a PDF's pages) that
 * fails to compute is an error, never an empty picture or a page left
 * out. Only a photo that is not open reads as nothing (the photos that
 * combined it redraw without it, as the editor asks when it closes).
 */

/** A photo's one step, which draws nothing, and its chain. */
const EDIT: StepJob = { id: 'edit', enabled: true, layers: [] };
const EDITED = chainsOf([EDIT])[0];

/** An open photo whose file fails to decode with `error`. */
function failing(id: string, error: Error): PhotoState {
  const decoding = Promise.reject(error);
  decoding.catch(() => {});
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source: null,
    decoding,
    size: null,
    proxy: null,
    steps: new Map(),
    chains: [],
    reports: new Map(),
    computing: new Map(),
    final: null,
    output: null,
    queue: Promise.resolve(),
    used: 0,
    dropped: false,
  } as unknown as PhotoState;
  photos.set(id, photo);
  return photo;
}

afterEach(() => {
  photos.clear();
  setScratch(null);
  setMemoryBudget(1024 * 1024 * 1024);
});

describe('reading another photo', () => {
  it('is nothing when the photo is not open', async () => {
    await expect(shownPixels('gone')).resolves.toBeNull();
  });

  it('is an error when the photo fails to compute', async () => {
    failing('broken', new Error('This file could not be read.'));
    await expect(shownPixels('broken')).rejects.toThrow(/could not be read/);
  });

  it('is nothing when the photo closes while it is read', async () => {
    const photo = failing('closing', new Error('This photo is not open.'));
    photo.dropped = true;
    await expect(shownPixels('closing')).resolves.toBeNull();
  });
});

/**
 * An open photo that was edited (its last result, `edited`, let go) and
 * whose edit fails to compute again with `error`; its file decodes.
 */
function editedAndLetGo(id: string, error: Error): PhotoState {
  const computing = Promise.reject(error);
  computing.catch(() => {});
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    // Its file, unedited.
    source: standSurface(device, new Float32Array(48), 4, 3),
    decoding: null,
    size: { width: 4, height: 3 },
    proxy: null,
    steps: new Map(),
    jobs: [{ id: 'edit', enabled: true, layers: [] }],
    chains: [EDITED],
    reports: new Map(),
    computing: new Map([[EDITED, computing]]),
    final: { chain: EDITED, surface: null },
    output: null,
    queue: Promise.resolve(),
    used: 0,
    dropped: false,
  } as unknown as PhotoState;
  photos.set(id, photo);
  return photo;
}

/** A step showing photo `id` (an image layer). */
const showing = (id: string): StepJob => ({
  id: 'image',
  enabled: true,
  layers: [{ id: 'layer', kind: 'image', props: { photos: [id] } }],
});

const input = {
  surface: standSurface(device, new Float32Array(48), 4, 3),
  settings: NO_SETTINGS,
};

describe('reading another photo while computing one back for a third', () => {
  it('reads it as it was edited, computed again, never its file', async () => {
    editedAndLetGo('c', new Error('C failed to compute.'));
    // Photo b, computed back for another photo, shows c.
    const done = await computeWith(
      input,
      showing('c'),
      { live: () => true, status: () => {}, restoring: new Set(['b']) },
      1,
    );
    expect(done.error).toMatch(/C failed to compute/);
  });

  it('is an error when photos show each other in a circle', async () => {
    editedAndLetGo('c', new Error('C failed to compute.'));
    await expect(shownPixels('c', new Set(['c']))).rejects.toThrow(/circle/);
  });
});

/**
 * An open photo of `size` with one step (`edit`) computed: its result at
 * full size and on its preview's copy, and that copy (the proxy).
 */
function computedPhoto(id: string, size: { width: number; height: number }) {
  const full = standSurface(device, new Float32Array(48), 4, 3);
  const preview = standSurface(device, new Float32Array(16), 2, 2);
  const proxy = standSurface(device, new Float32Array(16), 2, 2);
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source: full,
    decoding: null,
    size,
    proxy,
    previews: new Map([
      [
        'edit',
        { chain: EDITED, surface: preview, settings: NO_SETTINGS, used: 0 },
      ],
    ]),
    previewing: new Map(),
    steps: new Map(),
    jobs: [{ id: 'edit', enabled: true, layers: [] }],
    chains: [EDITED],
    reports: new Map(),
    computing: new Map(),
    final: { chain: EDITED, surface: full },
    output: null,
    queue: Promise.resolve(),
    used: 0,
    dropped: false,
  } as unknown as PhotoState;
  photos.set(id, photo);
  return { photo, full, preview, proxy };
}

describe('reading another photo while its steps change', () => {
  it('reads it as it shows when it is done, never a step its steps no longer have', async () => {
    const c = openStand(
      photos,
      'c',
      1,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    const second: StepJob = { id: 'second', enabled: true, layers: [] };
    c.jobs = [EDIT, second];
    c.chains = chainsOf(c.jobs);
    c.final = { chain: c.chains[1], surface: null };
    // Its last step is being worked out by its run, which a new run
    // replaces: the last step removed.
    c.computing.set(
      c.chains[1],
      Promise.resolve().then(() => {
        c.jobs = [EDIT];
        c.chains = chainsOf(c.jobs);
        throw STALE;
      }),
    );
    await expect(shownPixels('c')).rejects.toBeInstanceOf(Waiting);
    expect(c.final.surface).toBeNull();
  });
});

describe('a step reading another photo that shows another result since its chain was made', () => {
  for (const at of ['full size', 'preview'] as const) {
    it(`waits, never reading that result under its chain (${at})`, async () => {
      const b = openStand(
        photos,
        'b',
        1,
        standSurface(device, new Float32Array(48), 4, 3),
      );
      b.final = { chain: 'b first', surface: b.source };
      const a = openStand(
        photos,
        'a',
        2,
        standSurface(device, new Float32Array(48), 4, 3),
      );
      a.jobs = [showing('b')];
      a.chains = chainsOf(a.jobs);
      // b's run ends with a new result before a's run for it begins.
      const edited = standSurface(device, new Float32Array(48).fill(1), 4, 3);
      b.jobs = [EDIT];
      b.chains = ['b edited'];
      b.final = { chain: 'b edited', surface: edited };
      const work = stepWork(a, 0, a.chains[0], {
        live: () => true,
        status: () => {},
        ...(at === 'preview' ? { shown: shownPreview } : {}),
      });
      await expect(otherPhotoFor('b', work)).rejects.toBeInstanceOf(Waiting);
    });
  }

  it('reads it when it still shows what the chain holds', async () => {
    const b = openStand(
      photos,
      'b',
      1,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    b.final = { chain: 'b first', surface: b.source };
    const a = openStand(
      photos,
      'a',
      2,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    a.jobs = [showing('b')];
    a.chains = chainsOf(a.jobs);
    const work = stepWork(a, 0, a.chains[0], {
      live: () => true,
      status: () => {},
    });
    const other = await otherPhotoFor('b', work);
    expect(other).not.toBeNull();
    other?.done();
  });
});

describe('photos that read each other, between results', () => {
  it('is an error, never a wait neither would end', async () => {
    for (const [id, other] of [
      ['a', 'b'],
      ['b', 'a'],
    ]) {
      const photo = openStand(
        photos,
        id,
        1,
        standSurface(device, new Float32Array(48), 4, 3),
      );
      photo.jobs = [showing(other)];
      photo.chains = [`${id} new`];
      photo.final = { chain: `${id} old`, surface: null };
    }
    // a's step reads b, whose run reads a.
    await expect(
      otherPhotoFor('b', {
        live: () => true,
        status: () => {},
        restoring: new Set(['a']),
      }),
    ).rejects.toThrow(/circle/);
  });

  it('is a wait for a photo they read whose circle leads elsewhere: its own run fails for it', async () => {
    for (const [id, other] of [
      ['b', 'c'],
      ['c', 'b'],
    ]) {
      const photo = openStand(
        photos,
        id,
        1,
        standSurface(device, new Float32Array(48), 4, 3),
      );
      photo.jobs = [showing(other)];
      photo.chains = [`${id} new`];
      photo.final = { chain: `${id} old`, surface: null };
    }
    // a's step reads b, in a circle with c that never reads a.
    const read = otherPhotoFor('b', {
      live: () => true,
      status: () => {},
      restoring: new Set(['a']),
    });
    await expect(read).rejects.toBeInstanceOf(Waiting);
    await expect(read).rejects.toHaveProperty('on', photos.get('b'));
  });
});

describe('asking for what reads a photo between results', () => {
  it('waits for that photo’s run to end, then is answered: a run, a frame, a file never hang', async () => {
    // b's steps changed and its last result is gone: a run of its new
    // ones goes on.
    const b = openStand(
      photos,
      'b',
      1,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    b.jobs = [EDIT];
    b.chains = ['new'];
    b.final = { chain: 'old', surface: null };
    b.pending = 1;
    const c = openStand(
      photos,
      'c',
      2,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    const work = { live: () => true, status: () => {} };
    let answered = false;
    let asks = 0;
    const asked = untilRead(() => {
      asks++;
      return otherPhotoFor('b', work);
    }).then((other) => {
      answered = true;
      return other;
    });
    await new Promise((settle) => setTimeout(settle, 10));
    expect(answered).toBe(false);
    expect(asks).toBe(1);
    // Another photo changes: not asked again, still waiting.
    changed(c);
    await new Promise((settle) => setTimeout(settle, 10));
    expect(answered).toBe(false);
    expect(asks).toBe(1);
    // b's run ends with its new result.
    const result = standSurface(device, new Float32Array(48).fill(0.5), 4, 3);
    b.final = { chain: 'new', surface: result };
    b.pending = 0;
    changed(b);
    const other = await asked;
    expect(asks).toBe(2);
    if (!other) throw new Error('b is open.');
    expect(bitsOf(await other.rows(0, 3))).toEqual(
      bitsOf(new Float32Array(48).fill(0.5)),
    );
    other.done();
  });

  it('is no longer asked once it is wanted no more (its photo’s new run asks itself)', async () => {
    const b = openStand(
      photos,
      'b',
      1,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    b.jobs = [EDIT];
    b.chains = ['new'];
    b.final = { chain: 'old', surface: null };
    b.pending = 1;
    // A run of a, waiting on b.
    const a = openStand(
      photos,
      'a',
      2,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    a.pending = 1;
    let wanted = true;
    let asks = 0;
    const asked = untilRead(
      () => {
        asks++;
        return shownPixels('b');
      },
      { still: () => wanted, self: a, own: 1 },
    );
    await new Promise((settle) => setTimeout(settle, 10));
    // A new run of a is asked for.
    wanted = false;
    a.pending = 2;
    changed(a);
    await expect(asked).resolves.toBeUndefined();
    expect(asks).toBe(1);
  });
});

describe('a run between results whose photo has a newer run waiting its turn', () => {
  it('ends at once, never holding up the newer run behind it', async () => {
    const b = openStand(
      photos,
      'b',
      1,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    b.pending = 1;
    const a = openStand(
      photos,
      'a',
      2,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    // This run and the newer one.
    a.pending = 2;
    await expect(
      untilRead(() => Promise.reject(waitingOn(b)), {
        still: () => false,
        self: a,
        own: 1,
      }),
    ).resolves.toBeUndefined();
  });
});

describe('a step reading another photo, its run replaced', () => {
  for (const at of ['full size', 'preview'] as const) {
    it(`waits, keeping nothing, when that photo shows another result since (${at})`, async () => {
      const b = openStand(
        photos,
        'b',
        1,
        standSurface(device, new Float32Array(48), 4, 3),
      );
      b.final = { chain: 'b old', surface: b.source };
      const a = openStand(
        photos,
        'a',
        2,
        standSurface(device, new Float32Array(48), 4, 3),
      );
      a.proxy = a.source;
      a.jobs = [showing('b')];
      a.chains = chainsOf(a.jobs);
      const chain = a.chains[0];
      // Its run, replaced, ends without the step; b's run ended meanwhile.
      const jobs = at === 'full size' ? a.computing : a.previewing;
      const replaced = Promise.resolve().then(() => {
        b.final = { chain: 'b new', surface: b.source };
        throw STALE;
      });
      jobs.set(chain, replaced);
      replaced.catch(() => jobs.delete(chain));
      const work = { live: () => true, status: () => {} };
      const read =
        at === 'full size' ? pixelsAt(a, 0, work) : previewAt(a, 0, work);
      // Its chain names b as it was: never b's new result under it.
      await expect(read).rejects.toBeInstanceOf(Waiting);
      expect(a.steps.size).toBe(0);
      expect(a.previews.size).toBe(0);
    });
  }
});

describe('reading another photo in a preview', () => {
  // A 24 MP photo is previewed on its 2048 px copy.
  const large = { width: 6000, height: 4000 };

  it('reads its last result as its own preview shows it, not at full size', async () => {
    const { preview } = computedPhoto('c', large);
    await expect(shownPreview('c')).resolves.toBe(preview);
  });

  it('reads its smaller copy when it has no steps', async () => {
    const { photo, proxy } = computedPhoto('c', large);
    photo.final = null;
    await expect(shownPreview('c')).resolves.toBe(proxy);
  });

  it('never reads its smaller copy for a result its steps no longer have', async () => {
    const { photo, proxy } = computedPhoto('c', large);
    photo.final = { chain: 'old', surface: null };
    photo.chains = ['new'];
    const failing = Promise.reject(new Error('The new steps failed.'));
    failing.catch(() => {});
    photo.previewing.set('new', failing);
    await expect(shownPreview('c')).rejects.toBeInstanceOf(Waiting);
    expect(photo.proxy).toBe(proxy);
  });

  it('reads the result it showed at full size, as the photo’s full size does, when its steps since changed', async () => {
    const { photo } = computedPhoto('c', large);
    // A run of new steps goes on (or failed): its last result is kept.
    const shown = standSurface(device, new Float32Array(48), 4, 3);
    photo.final = { chain: 'old', surface: shown };
    photo.chains = ['new'];
    // Its new steps' preview, never shown while full size reads the old.
    const newer = standSurface(device, new Float32Array(16), 2, 2);
    photo.previewing.set(
      'new',
      Promise.resolve({ surface: newer, settings: NO_SETTINGS }),
    );
    await expect(shownPreview('c')).resolves.toBe(shown);
    await expect(keptPixels('c')).resolves.toBe(shown);
  });

  it('reads a photo small enough to preview as it is at its size', async () => {
    const { full } = computedPhoto('c', { width: 2000, height: 1000 });
    await expect(shownPreview('c')).resolves.toBe(full);
  });

  it('is nothing when the photo is not open, and an error in a circle', async () => {
    await expect(shownPreview('gone')).resolves.toBeNull();
    computedPhoto('c', large);
    await expect(shownPreview('c', new Set(['c']))).rejects.toThrow(/circle/);
  });

  it('is how a step reads the photos it shows, when its work says so', async () => {
    const asked: string[] = [];
    const done = await computeWith(
      input,
      showing('c'),
      {
        live: () => true,
        status: () => {},
        restoring: new Set(['b']),
        shown: async (id, through) => {
          asked.push(id, ...(through ?? []));
          throw new Error('C’s preview failed.');
        },
      },
      0.5,
    );
    expect(asked).toEqual(['c', 'b']);
    expect(done.error).toMatch(/preview failed/);
  });
});

describe('where another photo is kept', () => {
  it('is its result on the GPU, as it is', async () => {
    const { full } = computedPhoto('c', { width: 6000, height: 4000 });
    await expect(keptPixels('c')).resolves.toBe(full);
  });

  it('is on the scratch when it was let go there, never read back', async () => {
    const { photo } = computedPhoto('c', { width: 6000, height: 4000 });
    const spill = standSurface(device, new Float32Array(48), 4, 3);
    (photo.final as { surface: unknown }).surface = null;
    photo.steps.set('edit', {
      chain: EDITED,
      surface: null,
      spill,
    } as never);
    // Nothing computes it (no device): it is where it was let go.
    await expect(keptPixels('c')).resolves.toBe(spill);
  });

  it('is its file’s pixels when it has no steps, on the scratch too', async () => {
    const { photo, full } = computedPhoto('c', { width: 6000, height: 4000 });
    photo.final = { chain: 'source', surface: null };
    await expect(keptPixels('c')).resolves.toBe(full);
    const spill = standSurface(device, new Float32Array(48), 4, 3);
    photo.source = null;
    photo.sourceSpill = spill;
    await expect(keptPixels('c')).resolves.toBe(spill);
  });

  it('is nothing when the photo is not open', async () => {
    await expect(keptPixels('gone')).resolves.toBeNull();
  });

  it('is never its file’s pixels for a result its steps no longer have', async () => {
    const { photo, full } = computedPhoto('c', { width: 6000, height: 4000 });
    // A run of new steps goes on (or failed): its last result is kept…
    const shown = standSurface(device, new Float32Array(48), 4, 3);
    photo.final = { chain: 'old', surface: shown };
    photo.chains = ['new'];
    await expect(keptPixels('c')).resolves.toBe(shown);
    // …or let go: its steps as they are now (which fail here), never its
    // file.
    photo.final = { chain: 'old', surface: null };
    const failing = Promise.reject(new Error('The new steps failed.'));
    failing.catch(() => {});
    photo.computing.set('new', failing);
    await expect(keptPixels('c')).rejects.toBeInstanceOf(Waiting);
    expect(photo.source).toBe(full);
  });

  it('is never worked out again as the result it showed once a photo it reads changed', async () => {
    // b reads c, and showed c as it was; c is edited since.
    const c = openStand(
      photos,
      'c',
      1,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    const b = openStand(
      photos,
      'b',
      2,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    b.jobs = [showing('c')];
    b.chains = chainsOf(b.jobs);
    b.final = { chain: b.chains[0], surface: null };
    c.jobs = [EDIT];
    c.chains = [EDITED];
    c.final = { chain: EDITED, surface: c.source };
    // Working b's steps out now would read c as it is now: never b's
    // result, and never kept as it.
    const now = standSurface(device, new Float32Array(48), 4, 3);
    b.computing.set(
      b.chains[0],
      Promise.resolve({ surface: now, settings: NO_SETTINGS }),
    );
    await expect(keptPixels('b')).rejects.toBeInstanceOf(Waiting);
    await expect(shownPixels('b')).rejects.toBeInstanceOf(Waiting);
    expect(b.final.surface).toBeNull();
    // A step reading it shows nothing and keeps nothing: its run ends,
    // and runs again when b's does.
    await expect(
      computeWith(
        input,
        showing('b'),
        { live: () => true, status: () => {} },
        1,
      ),
    ).rejects.toBeInstanceOf(Waiting);
    // b's run failed: the step's run fails with it, keeping nothing.
    b.failed = { photoId: 'b', why: 'b failed to compute.' };
    await expect(
      computeWith(
        input,
        showing('b'),
        { live: () => true, status: () => {} },
        1,
      ),
    ).rejects.toThrow(/A photo this reads failed: b failed to compute/);
    // b failed for a photo it reads in turn: one message, that photo's why.
    b.failed = failureOf(
      new OtherFailed({ photoId: 'c', why: 'c failed to compute.' }),
      'b',
    );
    expect(b.failed.photoId).toBe('c');
    await expect(
      computeWith(
        input,
        showing('b'),
        { live: () => true, status: () => {} },
        1,
      ),
    ).rejects.toThrow(/^A photo this reads failed: c failed to compute\.$/);
  });

  it('reads the result it showed from where its step kept it, its steps since changed', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    const { codec } = standCodec(device);
    setScratch(scratch, codec);
    const c = openStand(
      photos,
      'c',
      1,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    c.jobs = [EDIT];
    c.chains = [EDITED];
    // Its result, let go to the scratch with its step.
    const made = spillSurface(
      standSurface(device, new Float32Array(48).fill(0.5), 4, 3),
      scratch,
      codec,
    );
    await made.written;
    c.steps.set('edit', {
      chain: EDITED,
      surface: null,
      spill: made.spilled,
    } as never);
    c.final = { chain: EDITED, surface: null };
    // A run of new steps goes on, its step changed (an undo back to it
    // may follow).
    c.jobs = [{ ...EDIT, enabled: false }];
    c.chains = chainsOf(c.jobs);
    await expect(keptPixels('c')).resolves.toBe(made.spilled);
    const back = await shownPixels('c');
    expect(back?.device).toBeTruthy();
    expect(c.steps.get('edit')?.surface).toBe(back);
  });
});

describe('a result kept only where its step went on the scratch', () => {
  it('stays for other photos as its step goes', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    const removed: string[] = [];
    const remove = scratch.remove.bind(scratch);
    scratch.remove = (name) => {
      removed.push(name);
      remove(name);
    };
    const { codec } = standCodec(device);
    setScratch(scratch, codec);
    const c = openStand(
      photos,
      'c',
      1,
      standSurface(device, new Float32Array(48), 4, 3),
    );
    const made = spillSurface(
      standSurface(device, new Float32Array(48).fill(0.5), 4, 3),
      scratch,
      codec,
    );
    await made.written;
    const step = { chain: EDITED, surface: null, spill: made.spilled };
    c.steps.set('edit', step as never);
    c.final = { chain: EDITED, surface: null };
    // A run of new steps removes it: its pixels are the result's now.
    c.jobs = [];
    c.chains = [];
    c.steps.delete('edit');
    forgetStepSpill(c, step);
    expect(removed).toEqual([]);
    expect(c.final.spill).toBe(made.spilled);
    // Read back for other photos, never a wait for the run.
    const back = await shownPixels('c');
    expect(bitsOf(floatsOfStand(back))).toEqual(
      bitsOf(new Float32Array(48).fill(0.5)),
    );
  });
});

describe('another photo a long step reads', () => {
  /** 4 × 3 RGBA, every float `v` and its place. */
  const pixels = (v: number) =>
    Float32Array.from({ length: 48 }, (_, i) => v + i / 64);

  it('is one result to the end, though it is edited meanwhile, its files kept till then', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    const removed: string[] = [];
    const remove = scratch.remove.bind(scratch);
    scratch.remove = (name) => {
      removed.push(name);
      remove(name);
    };
    const { codec } = standCodec(device);
    setScratch(scratch, codec);
    const onDisk = async (v: number) => {
      const made = spillSurface(
        standSurface(device, pixels(v), 4, 3),
        scratch,
        codec,
      );
      await made.written;
      return made.spilled;
    };
    // Photo c's result, let go to the scratch.
    const { photo } = computedPhoto('c', { width: 4, height: 3 });
    const before = await onDisk(1);
    (photo.final as { surface: unknown }).surface = null;
    const entry = { chain: EDITED, surface: null, spill: before };
    photo.steps.set('edit', entry as never);
    const work = { live: () => true, status: () => {} };
    const other = await otherPhotoFor('c', work);
    if (!other) throw new Error('c is open.');
    const want = pixels(1);
    expect(bitsOf(await other.rows(0, 1))).toEqual(
      bitsOf(want.subarray(0, 16)),
    );
    // c is edited: its new result on the scratch, the old one forgotten.
    entry.spill = await onDisk(2);
    entry.chain = 'edited again';
    photo.chains = ['edited again'];
    (photo.final as { chain: string }).chain = 'edited again';
    forgetSpill(before);
    // The rest of the step reads the result it began with, nothing mixed.
    expect(bitsOf(await other.rows(1, 3))).toEqual(
      bitsOf(want.subarray(16, 48)),
    );
    const picture = await other.picture();
    expect(bitsOf(floatsOfStand({ ...before, tiles: [{ picture }] }))).toEqual(
      bitsOf(want),
    );
    expect(removed).toEqual([]);
    // Done: the old result's files go.
    other.done();
    await new Promise((settle) => setTimeout(settle, 0));
    expect(removed).toHaveLength(1);
  });

  /** A sweep: what was let go is closed in a task of its own. */
  const swept = () => new Promise((settle) => setTimeout(settle, 0));

  /**
   * Photo `photo`'s file, when it is decoded again (`sourceOf`), gives
   * `floats` (Vitest decodes no files): the engine's own way to it, the
   * file's decoding alone stood in for.
   */
  const decodedAgain = (photo: PhotoState, floats: Float32Array) => {
    photo.decoding = Promise.resolve(standSurface(device, floats, 4, 3));
  };

  it('is read where the engine wrote it once a layer let its picture go, the same pixels', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    setScratch(scratch, standCodec(device).codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    const onGpu = c.source as Surface;
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    // Memory is short: c goes to the scratch, and its picture is closed.
    setMemoryBudget(1);
    trim();
    await swept();
    expect(c.source).toBeNull();
    expect(isClosed(onGpu)).toBe(true);
    expect(bitsOf(await other.rows(0, 3))).toEqual(bitsOf(pixels(1)));
    other.done();
  });

  it('is bound where it is on the GPU, held only while a band reads it', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    setScratch(scratch, standCodec(device).codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    const kept = c.source as Surface;
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    const there = await other.onGpu();
    expect(there?.picture).toBe(pictureOf(kept));
    // Memory is short: it stays while the band reads it, and goes after.
    setMemoryBudget(1);
    trim();
    await swept();
    expect(isClosed(kept)).toBe(false);
    there?.done();
    await swept();
    trim();
    await swept();
    expect(isClosed(kept)).toBe(true);
    // On the scratch now: its rows are read there, never all put up.
    expect(await other.onGpu()).toBeNull();
    expect(bitsOf(await other.rows(0, 3))).toEqual(bitsOf(pixels(1)));
    other.done();
  });

  it('is read where the engine wrote its step’s result as it let steps go, the same pixels', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    setScratch(scratch, standCodec(device).codec);
    // c's one step's result, its last result let go from it: kept as the
    // step's. Another photo reads c, so c's own pixels stay longer.
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    c.jobs = [EDIT];
    c.chains = [EDITED];
    const result = standSurface(device, pixels(2), 4, 3);
    const entry = {
      chain: EDITED,
      surface: result,
      spill: null,
      settings: NO_SETTINGS,
      report: Promise.resolve(),
      used: 0,
    };
    c.steps.set('edit', entry as never);
    c.final = { chain: EDITED, surface: null };
    const reader = openStand(
      photos,
      'reader',
      2,
      standSurface(device, pixels(8), 4, 3),
    );
    reader.jobs = [showing('c')];
    const newest = openStand(
      photos,
      'newest',
      3,
      standSurface(device, pixels(9), 4, 3),
    );
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    // Room for every photo's file but c's step: that goes to the scratch
    // as steps are let go, c's file stays.
    setMemoryBudget(
      [c.source, reader.source, newest.source].reduce(
        (total, each) => total + surfaceBytes(each as Surface),
        0,
      ),
    );
    trim();
    await swept();
    expect(entry.surface).toBeNull();
    expect(entry.spill).not.toBeNull();
    expect(c.source).not.toBeNull();
    expect(isClosed(result)).toBe(true);
    expect(bitsOf(await other.rows(0, 3))).toEqual(bitsOf(pixels(2)));
    other.done();
  });

  it('keeps the picture a layer has where it is till the layer lets it go', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    setScratch(scratch, standCodec(device).codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    const onGpu = c.source as Surface;
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    const picture = await other.picture();
    // Memory is short: c is written to the scratch, its picture let go.
    setMemoryBudget(1);
    trim();
    await swept();
    expect(c.source).toBeNull();
    // The layer reads it again: the picture it has, still open.
    expect(await other.picture()).toBe(picture);
    await swept();
    expect(isClosed(onGpu)).toBe(false);
    other.letGo();
    await swept();
    expect(isClosed(onGpu)).toBe(true);
    expect(bitsOf(await other.rows(0, 3))).toEqual(bitsOf(pixels(1)));
    other.done();
  });

  it('holds none of the shots a merge reads a band at a time on the GPU past the budget', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    // What each band read takes off the scratch.
    const reads: number[] = [];
    const readPart = scratch.readPart.bind(scratch);
    scratch.readPart = (name, at, bytes) => {
      reads.push(bytes);
      return readPart(name, at, bytes);
    };
    const { codec, made } = standCodec(device);
    setScratch(scratch, codec);
    const shots = [1, 2, 3].map(
      (v) =>
        openStand(photos, `shot ${v}`, v, standSurface(device, pixels(v), 4, 3))
          .source as Surface,
    );
    const merging = standSurface(device, pixels(9), 4, 3);
    openStand(photos, 'merging', 9, merging);
    const work = { live: () => true, status: () => {} };
    // Merge photos past the budget, not lined up: each shot's rows only,
    // never its picture.
    const others = await Promise.all(
      [1, 2, 3].map((v) => otherPhotoFor(`shot ${v}`, work)),
    );
    // The budget holds the photo merging, the shots on the scratch
    // (`stackWork`'s `inPlace`).
    const budget = surfaceBytes(merging);
    setMemoryBudget(budget);
    /** What is on the GPU now: the shots and the photo merging still open, and every picture read back. */
    const onGpu = () =>
      [...shots, merging]
        .filter((each) => !isClosed(each))
        .reduce((total, each) => total + surfaceBytes(each), 0) +
      made.pictures * surfaceBytes(merging);
    // A band at a time, row by row, each shot in turn, under the budget's
    // pressure throughout: the most held is the photo merging alone, and
    // each read takes one band of one shot off the scratch.
    let most = 0;
    const merged = others.map(() => new Float32Array(48));
    for (let row = 0; row < 3; row++) {
      for (const [i, other] of others.entries()) {
        if (!other) throw new Error('The shot is open.');
        trim();
        await swept();
        most = Math.max(most, onGpu());
        merged[i].set(await other.rows(row, row + 1), row * 16);
        most = Math.max(most, onGpu());
      }
    }
    expect(most).toBeLessThanOrEqual(budget);
    expect(made.pictures).toBe(0);
    expect(Math.max(...reads)).toBeLessThanOrEqual(4 * 16);
    for (const [i, other] of others.entries()) {
      expect(bitsOf(merged[i])).toEqual(bitsOf(pixels(i + 1)));
      other?.done();
    }
  });

  it('holds the result it showed, its steps since changed, to the step’s end', async () => {
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    // A run of new steps goes on (or failed): c still shows its last
    // result, which can't be worked out again.
    const shown = standSurface(device, pixels(2), 4, 3);
    c.jobs = [{ id: 'edit', enabled: true, layers: [] }];
    c.chains = ['new'];
    c.final = { chain: 'old', surface: shown };
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    const picture = (await other.picture()) as Stand;
    expect(bitsOf(picture.floats)).toEqual(bitsOf(pixels(2)));
    other.letGo();
    // Memory is short, with no scratch: c's pixels go, but that result
    // stays for the step, read as it was (let go, the step would only
    // begin again and find it so, again and again).
    setMemoryBudget(1);
    trim();
    await swept();
    expect(c.final.surface).toBeNull();
    expect(isClosed(shown)).toBe(false);
    expect(await other.picture()).toBe(picture);
    other.done();
    await swept();
    expect(isClosed(shown)).toBe(true);
  });

  it('holds none of the results that can’t be worked out again on the GPU past the budget, the scratch taking them', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    const { codec, made } = standCodec(device);
    setScratch(scratch, codec);
    // Three photos whose runs of new steps go on: each shows a result its
    // steps no longer have, no step holding it.
    const shown = [1, 2, 3].map((v) => {
      const photo = openStand(
        photos,
        `stale ${v}`,
        v,
        standSurface(device, pixels(v + 10), 4, 3),
      );
      const result = standSurface(device, pixels(v), 4, 3);
      photo.jobs = [EDIT];
      photo.chains = ['new'];
      photo.final = { chain: 'old', surface: result };
      return result;
    });
    const merging = standSurface(device, pixels(9), 4, 3);
    openStand(photos, 'merging', 9, merging);
    const work = { live: () => true, status: () => {} };
    const others = await Promise.all(
      [1, 2, 3].map((v) => otherPhotoFor(`stale ${v}`, work)),
    );
    const budget = surfaceBytes(merging);
    setMemoryBudget(budget);
    const onGpu = () =>
      [...shown, merging]
        .filter((each) => !isClosed(each))
        .reduce((total, each) => total + surfaceBytes(each), 0) +
      made.pictures * surfaceBytes(merging);
    // Read a band at a time under the budget's pressure: each result goes
    // to the scratch and is read there, never held on the GPU past it.
    let most = 0;
    const merged = others.map(() => new Float32Array(48));
    for (let row = 0; row < 3; row++) {
      for (const [i, other] of others.entries()) {
        if (!other) throw new Error('The photo is open.');
        trim();
        await swept();
        most = Math.max(most, onGpu());
        merged[i].set(await other.rows(row, row + 1), row * 16);
        most = Math.max(most, onGpu());
      }
    }
    expect(most).toBeLessThanOrEqual(budget);
    for (const [i, other] of others.entries()) {
      expect(bitsOf(merged[i])).toEqual(bitsOf(pixels(i + 1)));
      other?.done();
    }
  });

  it('counts a result it holds with no scratch in the budget, other pixels going for it', async () => {
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    const newest = openStand(
      photos,
      'newest',
      9,
      standSurface(device, pixels(9), 4, 3),
    );
    const shown = standSurface(device, pixels(2), 4, 3);
    c.jobs = [EDIT];
    c.chains = ['new'];
    c.final = { chain: 'old', surface: shown };
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    setMemoryBudget(1);
    trim();
    await swept();
    // Held for the step, though c let it go: it counts.
    expect(isClosed(shown)).toBe(false);
    const d = openStand(photos, 'd', 2, standSurface(device, pixels(4), 4, 3));
    setMemoryBudget(
      surfaceBytes(newest.source as Surface) + surfaceBytes(shown),
    );
    trim();
    expect(d.source).toBeNull();
    other.done();
  });

  it('is no longer wanted when a photo it reads in turn shows another result now', async () => {
    // a reads b, which reads c: b's result is of c as c showed then.
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(3), 4, 3));
    const b = openStand(photos, 'b', 2, standSurface(device, pixels(5), 4, 3));
    b.jobs = [showing('c')];
    b.chains = chainsOf(b.jobs);
    const shown = standSurface(device, pixels(2), 4, 3);
    b.final = { chain: b.chains[0], surface: shown };
    const other = await otherPhotoFor('b', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('b is open.');
    other.letGo();
    // c is edited, and b's result let go, before b's run for it.
    c.final = { chain: 'c edited', surface: c.source };
    b.final.surface = null;
    retire([shown]);
    await swept();
    await expect(other.picture()).rejects.toBe(STALE);
    other.done();
  });

  it('holds its result when a photo it reads in turn can’t be worked out again itself', async () => {
    // a reads b, which reads c; c's run of new steps goes on.
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(3), 4, 3));
    c.jobs = [EDIT];
    c.chains = ['c new'];
    c.final = { chain: 'c old', surface: c.source };
    const b = openStand(photos, 'b', 2, standSurface(device, pixels(5), 4, 3));
    b.jobs = [showing('c')];
    b.chains = chainsOf(b.jobs);
    const shown = standSurface(device, pixels(2), 4, 3);
    b.final = { chain: b.chains[0], surface: shown };
    const other = await otherPhotoFor('b', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('b is open.');
    other.letGo();
    b.final.surface = null;
    retire([shown]);
    await swept();
    // Held to the step's end: read as it was, never worked out again.
    const picture = (await other.picture()) as Stand;
    expect(bitsOf(picture.floats)).toEqual(bitsOf(pixels(2)));
    expect(b.computing.size).toBe(0);
    other.done();
    await swept();
    expect(isClosed(shown)).toBe(true);
  });

  for (const read of ['rows', 'picture'] as const) {
    it(`is found again when the copy the engine wrote can’t be read back, the same pixels (${read})`, async () => {
      // A full disk: every write fails.
      const scratch = await openScratch(scratchFolder().folder, 1 << 20);
      scratch.write = async () => null;
      setScratch(scratch, standCodec(device).codec);
      const c = openStand(
        photos,
        'c',
        1,
        standSurface(device, pixels(1), 4, 3),
      );
      openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
      const other = await otherPhotoFor('c', {
        live: () => true,
        status: () => {},
      });
      if (!other) throw new Error('c is open.');
      other.letGo();
      setMemoryBudget(1);
      trim();
      await swept();
      expect(c.source).toBeNull();
      // Its write failed: that copy is forgotten at once, never read.
      expect(c.sourceSpill).toBeNull();
      decodedAgain(c, pixels(1));
      const floats =
        read === 'rows'
          ? await other.rows(0, 3)
          : ((await other.picture()) as Stand).floats;
      expect(bitsOf(floats)).toEqual(bitsOf(pixels(1)));
      other.done();
    });
  }

  it('writes no more to a full disk once a write failed, till files leave it', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    let writes = 0;
    scratch.write = async () => {
      writes++;
      return null;
    };
    setScratch(scratch, standCodec(device).codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 9, standSurface(device, pixels(9), 4, 3));
    setMemoryBudget(1);
    trim();
    await swept();
    expect(writes).toBe(1);
    // Its file decoded again, and let go again: not written again.
    c.source = standSurface(device, pixels(1), 4, 3);
    trim();
    await swept();
    expect(c.source).toBeNull();
    expect(c.sourceSpill).toBeNull();
    expect(writes).toBe(1);
  });

  it('writes to a full disk again after a while, other files may have gone', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    let room = false;
    const write = scratch.write.bind(scratch);
    scratch.write = async (data) => (room ? write(data) : null);
    setScratch(scratch, standCodec(device).codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 9, standSurface(device, pixels(9), 4, 3));
    setMemoryBudget(1);
    trim();
    await swept();
    expect(c.sourceSpill).toBeNull();
    // Room on the disk again, and a while later: written.
    room = true;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 60_000);
      c.source = standSurface(device, pixels(1), 4, 3);
      trim();
      await swept();
      expect(c.sourceSpill).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('writes on when pixels could not be read off the device, the disk not full', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    let writes = 0;
    const write = scratch.write.bind(scratch);
    scratch.write = (data) => {
      writes++;
      return write(data);
    };
    const { codec } = standCodec(device);
    const bytes = codec.bytes;
    // The first picture can't be read back (its device was lost).
    let reads = 0;
    codec.bytes = (on, picture) =>
      reads++ ? bytes(on, picture) : Promise.reject(new Error('Lost.'));
    setScratch(scratch, codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 9, standSurface(device, pixels(9), 4, 3));
    setMemoryBudget(1);
    trim();
    await swept();
    expect(c.sourceSpill).toBeNull();
    c.source = standSurface(device, pixels(1), 4, 3);
    trim();
    await swept();
    expect(writes).toBe(1);
    expect(c.sourceSpill).not.toBeNull();
  });

  it('keeps the copy the engine wrote when putting it back up fails, the step showing why', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    const { codec } = standCodec(device);
    // The device is lost once, as the copy is put back up.
    let lost = true;
    setScratch(scratch, {
      ...codec,
      device: async () => {
        if (!lost) return codec.device();
        lost = false;
        throw new Error('The device was lost.');
      },
    });
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    setMemoryBudget(1);
    trim();
    await swept();
    const spilled = c.sourceSpill;
    expect(spilled).not.toBeNull();
    await expect(other.picture()).rejects.toThrow(/device was lost/);
    // Its files kept: read again, the same pixels.
    expect(c.sourceSpill).toBe(spilled);
    const picture = (await other.picture()) as Stand;
    expect(bitsOf(picture.floats)).toEqual(bitsOf(pixels(1)));
    other.done();
  });

  it('is an error the step shows, not STALE, when that copy can’t be had again either', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    scratch.write = async () => null;
    setScratch(scratch, standCodec(device).codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    setMemoryBudget(1);
    trim();
    await swept();
    // Its file can't be decoded again either.
    const failing = Promise.reject(new Error('Its file could not be read.'));
    failing.catch(() => {});
    c.decoding = failing;
    await expect(other.picture()).rejects.toThrow(/could not be read/);
    other.done();
  });

  it('is no longer wanted when an edit let its picture go meanwhile', async () => {
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    const onGpu = c.source as Surface;
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    // An edit, and the picture let go, nowhere else.
    c.jobs = [{ id: 'edit', enabled: true, layers: [] }];
    c.chains = [EDITED];
    c.final = {
      chain: EDITED,
      surface: standSurface(device, pixels(2), 4, 3),
    };
    c.source = null;
    retire([onGpu]);
    await swept();
    await expect(other.rows(0, 1)).rejects.toBe(STALE);
    other.done();
  });

  it('is no longer wanted when an edit forgot where the engine wrote it', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    setScratch(scratch, standCodec(device).codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    setMemoryBudget(1);
    trim();
    await swept();
    // An edit, before the step reads it again: its files go.
    c.jobs = [{ id: 'edit', enabled: true, layers: [] }];
    c.chains = [EDITED];
    c.final = {
      chain: EDITED,
      surface: standSurface(device, pixels(2), 4, 3),
    };
    forgetSpill(c.sourceSpill);
    await expect(other.rows(0, 1)).rejects.toBe(STALE);
    other.done();
  });

  it('follows its file’s pixels read back from the scratch when they are let go again', async () => {
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    setScratch(scratch, standCodec(device).codec);
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    setMemoryBudget(1);
    trim();
    await swept();
    // Read back: its files stay on the scratch, the same pixels.
    setMemoryBudget(1 << 30);
    const readBack = await sourceOf(c);
    expect(c.sourceSpill).not.toBeNull();
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    setMemoryBudget(1);
    trim();
    await swept();
    expect(isClosed(readBack)).toBe(true);
    expect(bitsOf(await other.rows(0, 3))).toEqual(bitsOf(pixels(1)));
    other.done();
  });

  /**
   * A step's way to photo `id` that finds `v`'s pixels as its preview (a
   * picture kept nowhere else), made again once it was let go; how many
   * times it was made.
   */
  const previewed = (id: string, v: number) => {
    let made = 0;
    const work = {
      live: () => true,
      status: () => {},
      shown: async (asked: string) => {
        const entry = photos.get(asked)?.previews.get('edit');
        if (asked !== id || !entry) return null;
        if (!entry.surface) {
          made++;
          entry.surface = standSurface(device, pixels(v), 4, 3);
        }
        return entry.surface;
      },
    };
    return { work, made: () => made };
  };

  it('is found again as it was when its preview is let go, kept nowhere', async () => {
    const { photo } = computedPhoto('c', { width: 6000, height: 4000 });
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    photo.previews.set('edit', {
      chain: EDITED,
      surface: null,
      settings: NO_SETTINGS,
      used: 0,
    } as never);
    const { work, made } = previewed('c', 1);
    const other = await otherPhotoFor('c', work);
    if (!other) throw new Error('c is open.');
    const first = photo.previews.get('edit')?.surface as Surface;
    other.letGo();
    setMemoryBudget(1);
    trim();
    await swept();
    expect(isClosed(first)).toBe(true);
    const picture = (await other.picture()) as Stand;
    expect(bitsOf(picture.floats)).toEqual(bitsOf(pixels(1)));
    expect(made()).toBe(2);
    other.done();
  });

  it('is found again through its own preview when that is let go, kept nowhere', async () => {
    // A 24 MP photo whose one step draws nothing: its preview is its
    // smaller copy's pixels.
    const small = Float32Array.from({ length: 16 }, (_, i) => 1 + i / 64);
    const { photo, proxy } = computedPhoto('c', { width: 6000, height: 4000 });
    photo.source = null;
    photo.final = { chain: EDITED, surface: null };
    const proxied = standSurface(device, small, 2, 2);
    photo.proxy = proxied;
    retire([proxy]);
    const preview = standSurface(device, small.slice(), 2, 2);
    photo.previews.set('edit', {
      chain: EDITED,
      surface: preview,
      settings: NO_SETTINGS,
      used: 0,
    } as never);
    const newest = openStand(
      photos,
      'newest',
      2,
      standSurface(device, pixels(9), 4, 3),
    );
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
      shown: shownPreview,
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    // Room for the newest photo and c's smaller copy only.
    setMemoryBudget(
      surfaceBytes(newest.source as Surface) + surfaceBytes(proxied),
    );
    trim();
    await swept();
    expect(isClosed(preview)).toBe(true);
    expect(photo.proxy).toBe(proxied);
    const picture = (await other.picture()) as Stand;
    expect(bitsOf(picture.floats)).toEqual(bitsOf(small));
    other.done();
  });

  it('is found again through its own steps when its result is let go, kept nowhere', async () => {
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    c.jobs = [EDIT];
    c.chains = [EDITED];
    // Its result, apart from its file's pixels (the step draws nothing).
    const result = standSurface(device, pixels(1), 4, 3);
    c.final = { chain: EDITED, surface: result };
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    c.final.surface = null;
    retire([result]);
    await swept();
    expect(isClosed(result)).toBe(true);
    expect(bitsOf(await other.rows(0, 3))).toEqual(bitsOf(pixels(1)));
    other.done();
  });

  it('is found again as it was when it is let go with no scratch', async () => {
    const c = openStand(photos, 'c', 1, standSurface(device, pixels(1), 4, 3));
    openStand(photos, 'newest', 2, standSurface(device, pixels(9), 4, 3));
    const onGpu = c.source as Surface;
    const other = await otherPhotoFor('c', {
      live: () => true,
      status: () => {},
    });
    if (!other) throw new Error('c is open.');
    other.letGo();
    setMemoryBudget(1);
    trim();
    await swept();
    expect(c.source).toBeNull();
    expect(c.sourceSpill ?? null).toBeNull();
    expect(isClosed(onGpu)).toBe(true);
    decodedAgain(c, pixels(1));
    const picture = (await other.picture()) as Stand;
    expect(bitsOf(picture.floats)).toEqual(bitsOf(pixels(1)));
    other.done();
  });
});
