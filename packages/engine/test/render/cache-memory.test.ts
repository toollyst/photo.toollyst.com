import { afterEach, describe, expect, it } from 'vitest';

import {
  type PixelCodec,
  setMemoryBudget,
  trim,
  useScratch,
} from '../../src/render/cache';
import {
  closePicture,
  emptyPool,
  newPicture,
  pooledPictureBytes,
} from '../../src/render/gpu/picture';
import { pixelsAt } from '../../src/render/pipeline';
import type { StepJob, StepReport } from '../../src/render/protocol';
import { openScratch } from '../../src/render/scratch';
import { drop } from '../../src/render/sources';
import {
  type Entry,
  NO_SETTINGS,
  type PhotoState,
  photos,
} from '../../src/render/state';
import { scratchFolder } from './scratch-folder';

/*
 * One memory budget (the user, 2026-10-24): the GPU's pool of pictures
 * counts in it and is the first to go when it is short; past it, the least
 * recently used pixels go to the disk's scratch and come back from there
 * exactly as they were, not computed again. A photo's files leave the
 * scratch when it closes.
 *
 * Bitmaps are stand-ins that carry their pixels as floats; the codec hands
 * those floats to the scratch and makes a stand-in of what comes back.
 */

type Stand = ImageBitmap & { floats: Float32Array };

const bitmap = (floats: Float32Array, width = 2, height = 1) =>
  ({ width, height, floats, close() {} }) as unknown as Stand;

let restored = 0;
const FLOATS_CODEC: PixelCodec = {
  bytes: async (each) => (each as Stand).floats.slice(),
  bitmap: async (width, height, data) => {
    restored++;
    return bitmap(new Float32Array(data).slice(), width, height);
  },
};

function open(id: string, used: number, source: Stand): PhotoState {
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source,
    decoding: null,
    size: { width: source.width, height: source.height },
    proxy: null,
    previews: new Map(),
    wake: null,
    revision: 0,
    jobs: [],
    chains: [],
    steps: new Map(),
    reports: new Map(),
    tell: null,
    computing: new Map(),
    previewing: new Map(),
    final: null,
    output: null,
    queue: Promise.resolve(),
    replaced: new Set(),
    used,
    dropped: false,
  } satisfies PhotoState;
  photos.set(id, photo);
  return photo;
}

/** A step of a layer kind no engine has: computing it again would fail. */
const STEP: StepJob = {
  id: 'step',
  enabled: true,
  layers: [{ id: 'nothing', kind: 'no-such-kind', props: {} }],
};

/** `photo` with one step computed into `pixels`. */
function withStep(photo: PhotoState, pixels: Stand): Entry {
  const entry: Entry = {
    chain: 'chain-1',
    bitmap: pixels,
    settings: NO_SETTINGS,
    report: { stepId: STEP.id, chain: 'chain-1' } as StepReport,
    used: 1,
  };
  photo.jobs = [STEP];
  photo.chains = ['chain-1'];
  photo.steps.set(STEP.id, entry);
  return entry;
}

/** A device that makes stand-in textures, counting those destroyed. */
function deviceOf() {
  const destroyed: unknown[] = [];
  const device = {
    limits: { maxTextureDimension2D: 16384 },
    createTexture({ size: [width, height] }: { size: number[] }) {
      const texture = {
        width,
        height,
        destroy: () => destroyed.push(texture),
      };
      return texture;
    },
  } as unknown as GPUDevice;
  return { device, destroyed };
}

/** Floats a picture may hold: past white, below black, and the odd ones. */
const ODD = () =>
  Float32Array.of(1.5, -0.25, 1 / 3, Number.NaN, -0, 1e-45, 3.4e38, 0.1);
const bitsOf = (floats: Float32Array) => [...new Uint32Array(floats.buffer)];

afterEach(() => {
  photos.clear();
  emptyPool();
  useScratch(null);
  setMemoryBudget(1024 * 1024 * 1024);
  restored = 0;
});

describe('the GPU pool in the budget', () => {
  it('counts', () => {
    const { device, destroyed } = deviceOf();
    const photo = open('photo', 1, bitmap(ODD()));
    closePicture(device, newPicture(device, 100, 100));
    // The photo's 8 bytes and the pool's 160,000 fit.
    setMemoryBudget(200_000);
    trim();
    expect(destroyed).toHaveLength(0);
    // They don't: the pool goes, the pixels stay.
    setMemoryBudget(1000);
    trim();
    expect(destroyed).toHaveLength(1);
    expect(pooledPictureBytes()).toBe(0);
    expect(photo.source).not.toBeNull();
  });

  it('goes before any pixels, the least recently let go first', () => {
    const { device, destroyed } = deviceOf();
    const old = open('old', 1, bitmap(ODD()));
    open('new', 2, bitmap(ODD()));
    const first = newPicture(device, 10, 10);
    const second = newPicture(device, 20, 20);
    closePicture(device, first);
    closePicture(device, second);
    // 1,600 + 6,400 pooled, 16 bytes of pixels: the first picture going is enough.
    setMemoryBudget(6_500);
    trim();
    expect(destroyed).toEqual([first.texture]);
    expect(old.source).not.toBeNull();
    // Less than the pixels: the pool empties, then the oldest photo goes.
    setMemoryBudget(10);
    trim();
    expect(destroyed).toEqual([first.texture, second.texture]);
    expect(old.source).toBeNull();
  });
});

describe('pixels past the budget', () => {
  it('go to the scratch and come back bit for bit, not computed again', async () => {
    const { folder, files } = scratchFolder();
    useScratch(await openScratch(folder, 1 << 20), FLOATS_CODEC);
    const old = open('old', 1, bitmap(Float32Array.of(0.2, 0.4)));
    const step = ODD();
    new Uint32Array(step.buffer)[3] = 0x7fc0beef;
    const entry = withStep(old, bitmap(step, 2, 1));
    open('new', 2, bitmap(Float32Array.of(0, 0)));
    setMemoryBudget(1);
    trim();
    expect(entry.bitmap).toBeNull();
    expect(old.source).toBeNull();
    expect(await entry.spill?.name).toBeTruthy();
    // The source and the step, one file each.
    expect(files.size).toBe(2);

    const node = await pixelsAt(old, 0, {
      live: () => true,
      status: () => {},
    });
    expect(bitsOf((node.bitmap as Stand).floats)).toEqual(bitsOf(step));
    expect(entry.bitmap).toBe(node.bitmap);
    // Read back, not computed: the source it would be computed from stays on the disk.
    expect(restored).toBe(1);
    expect(old.source).toBeNull();
  });

  it('are not written again when they go a second time', async () => {
    const { folder, files } = scratchFolder();
    useScratch(await openScratch(folder, 1 << 20), FLOATS_CODEC);
    const old = open('old', 1, bitmap(Float32Array.of(0.2, 0.4)));
    const entry = withStep(old, bitmap(ODD(), 2, 1));
    open('new', 2, bitmap(Float32Array.of(0, 0)));
    setMemoryBudget(1);
    trim();
    const first = await entry.spill?.name;
    await pixelsAt(old, 0, { live: () => true, status: () => {} });
    trim();
    expect(entry.bitmap).toBeNull();
    expect(await entry.spill?.name).toBe(first);
    expect(files.size).toBe(2);
  });

  it('read the source back instead of decoding it', async () => {
    const { folder } = scratchFolder();
    useScratch(await openScratch(folder, 1 << 20), FLOATS_CODEC);
    const source = ODD();
    const old = open('old', 1, bitmap(source, 2, 1));
    open('new', 2, bitmap(Float32Array.of(0, 0)));
    setMemoryBudget(1);
    trim();
    expect(old.source).toBeNull();
    const node = await pixelsAt(old, -1, {
      live: () => true,
      status: () => {},
    });
    expect(bitsOf((node.bitmap as Stand).floats)).toEqual(bitsOf(source));
  });

  it('are let go when the scratch has no room', async () => {
    const { folder, files } = scratchFolder();
    useScratch(await openScratch(folder, 4), FLOATS_CODEC);
    const old = open('old', 1, bitmap(Float32Array.of(0.2, 0.4)));
    const entry = withStep(old, bitmap(ODD(), 2, 1));
    open('new', 2, bitmap(Float32Array.of(0, 0)));
    setMemoryBudget(1);
    trim();
    expect(await entry.spill?.name).toBeNull();
    expect(files.size).toBe(0);
  });

  it('leave the scratch when their photo closes', async () => {
    const { folder, files } = scratchFolder();
    useScratch(await openScratch(folder, 1 << 20), FLOATS_CODEC);
    const old = open('old', 1, bitmap(Float32Array.of(0.2, 0.4)));
    const entry = withStep(old, bitmap(ODD(), 2, 1));
    open('new', 2, bitmap(Float32Array.of(0, 0)));
    setMemoryBudget(1);
    trim();
    await entry.spill?.name;
    expect(files.size).toBe(2);
    drop(old);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(files.size).toBe(0);
  });
});
