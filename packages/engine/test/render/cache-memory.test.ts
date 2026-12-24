import { afterEach, describe, expect, it } from 'vitest';

import {
  pin,
  setMemoryBudget,
  setScratch,
  trim,
  unpin,
} from '../../src/render/cache';
import { deviceWasLost } from '../../src/render/gpu/device';
import {
  closePicture,
  emptyPool,
  newPicture,
  pooledPictureBytes,
} from '../../src/render/gpu/picture';
import { pixelsAt } from '../../src/render/pipeline';
import type { StepJob, StepReport } from '../../src/render/protocol';
import { openScratch } from '../../src/render/scratch';
import { drop, sourceOf } from '../../src/render/sources';
import {
  type Entry,
  NO_SETTINGS,
  type PhotoState,
  photos,
} from '../../src/render/state';
import {
  type Surface,
  spillSurface,
  tiledSurface,
  unspillSurface,
} from '../../src/render/surface';
import { scratchFolder } from './scratch-folder';
import {
  bitsOf,
  floatsOfStand,
  openStand as openWith,
  type Stand,
  standCodec,
  standDevice,
  standPicture,
  standSurface,
} from './stand-ins';

/*
 * One memory budget (the user, 2026-10-24): the GPU's pool of pictures
 * counts in it and is the first to go when it is short; past it, the least
 * recently used pixels go to the disk's scratch and come back from there
 * exactly as they were, not computed again. A photo's files leave the
 * scratch when it closes. A lost GPU device takes every picture on it at
 * once: what was on the scratch comes back from it, bit for bit, and is
 * not computed again.
 *
 * Pictures are stand-ins that carry their pixels as floats (`stand-ins.ts`);
 * the codec hands those floats to the scratch and makes a stand-in of what
 * comes back.
 */

const { device } = standDevice();
const { codec, made } = standCodec(device);

const open = (id: string, used: number, source: Surface): PhotoState =>
  openWith(photos, id, used, source);

/** A step of a layer kind no engine has: computing it again would fail. */
const STEP: StepJob = {
  id: 'step',
  enabled: true,
  layers: [{ id: 'nothing', kind: 'no-such-kind', props: {} }],
};

/** `photo` with one step computed into `pixels`. */
function withStep(photo: PhotoState, pixels: Surface): Entry {
  const entry: Entry = {
    chain: 'chain-1',
    surface: pixels,
    settings: NO_SETTINGS,
    report: Promise.resolve({
      stepId: STEP.id,
      chain: 'chain-1',
    } as StepReport),
    used: 1,
  };
  photo.jobs = [STEP];
  photo.chains = ['chain-1'];
  photo.steps.set(STEP.id, entry);
  return entry;
}

/** Floats a picture may hold: past white, below black, and the odd ones. */
const ODD = () =>
  Float32Array.of(1.5, -0.25, 1 / 3, Number.NaN, -0, 1e-45, 3.4e38, 0.1);

/** A one-pixel-tall surface of `floats` on the stand-in device. */
const pixels = (floats: Float32Array) => standSurface(device, floats);

/** The name of the file a spilled surface's first tile went to. */
async function fileOf(spilled: Surface | null | undefined) {
  const tile = spilled?.tiles[0];
  return tile && 'spill' in tile ? tile.spill.name : undefined;
}

afterEach(() => {
  photos.clear();
  emptyPool();
  setScratch(null);
  setMemoryBudget(1024 * 1024 * 1024);
  made.pictures = 0;
});

describe('the GPU pool in the budget', () => {
  it('counts', () => {
    const { device: gpu, destroyed } = standDevice();
    const photo = open('photo', 1, pixels(ODD()));
    closePicture(gpu, newPicture(gpu, 100, 100));
    // The photo's 32 bytes and the pool's 160,000 fit.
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
    const { device: gpu, destroyed } = standDevice();
    const old = open('old', 1, pixels(ODD()));
    open('new', 2, pixels(ODD()));
    const first = newPicture(gpu, 10, 10);
    const second = newPicture(gpu, 20, 20);
    closePicture(gpu, first);
    closePicture(gpu, second);
    // 1,600 + 6,400 pooled, 64 bytes of pixels: the first picture going is enough.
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

  it('counts pixels at 16 bytes a pixel, floats as the GPU holds them', () => {
    const old = open(
      'old',
      1,
      standSurface(device, new Float32Array(400), 10, 10),
    );
    open('new', 2, pixels(ODD()));
    // 1,600 + 32 bytes.
    setMemoryBudget(1_632);
    trim();
    expect(old.source).not.toBeNull();
    setMemoryBudget(1_631);
    trim();
    expect(old.source).toBeNull();
  });
});

describe('pixels past the budget', () => {
  it('go to the scratch and come back bit for bit, not computed again', async () => {
    const { folder, files } = scratchFolder();
    setScratch(await openScratch(folder, 1 << 20), codec);
    const old = open('old', 1, pixels(Float32Array.of(0.2, 0.4, 0.6, 1)));
    const step = ODD();
    new Uint32Array(step.buffer)[3] = 0x7fc0beef;
    const entry = withStep(old, pixels(step));
    open('new', 2, pixels(Float32Array.of(0, 0, 0, 0)));
    setMemoryBudget(1);
    trim();
    expect(entry.surface).toBeNull();
    expect(old.source).toBeNull();
    expect(await fileOf(entry.spill)).toBeTruthy();
    // The source and the step, one file each.
    expect(files.size).toBe(2);

    const node = await pixelsAt(old, 0, {
      live: () => true,
      status: () => {},
    });
    expect(bitsOf(floatsOfStand(node.surface))).toEqual(bitsOf(step));
    expect(entry.surface).toBe(node.surface);
    // Read back, not computed: the source it would be computed from stays on the disk.
    expect(made.pictures).toBe(1);
    expect(old.source).toBeNull();
  });

  it('are not written again when they go a second time', async () => {
    const { folder, files } = scratchFolder();
    setScratch(await openScratch(folder, 1 << 20), codec);
    const old = open('old', 1, pixels(Float32Array.of(0.2, 0.4, 0.6, 1)));
    const entry = withStep(old, pixels(ODD()));
    open('new', 2, pixels(Float32Array.of(0, 0, 0, 0)));
    setMemoryBudget(1);
    trim();
    const first = await fileOf(entry.spill);
    await pixelsAt(old, 0, { live: () => true, status: () => {} });
    trim();
    expect(entry.surface).toBeNull();
    expect(await fileOf(entry.spill)).toBe(first);
    expect(files.size).toBe(2);
  });

  it('read the source back instead of decoding it', async () => {
    const { folder } = scratchFolder();
    setScratch(await openScratch(folder, 1 << 20), codec);
    const source = ODD();
    const old = open('old', 1, pixels(source));
    open('new', 2, pixels(Float32Array.of(0, 0, 0, 0)));
    setMemoryBudget(1);
    trim();
    expect(old.source).toBeNull();
    const node = await pixelsAt(old, -1, {
      live: () => true,
      status: () => {},
    });
    expect(bitsOf(floatsOfStand(node.surface))).toEqual(bitsOf(source));
  });

  it('are let go when the scratch has no room', async () => {
    const { folder, files } = scratchFolder();
    setScratch(await openScratch(folder, 4), codec);
    const old = open('old', 1, pixels(Float32Array.of(0.2, 0.4, 0.6, 1)));
    const entry = withStep(old, pixels(ODD()));
    open('new', 2, pixels(Float32Array.of(0, 0, 0, 0)));
    setMemoryBudget(1);
    trim();
    expect(await fileOf(entry.spill)).toBeNull();
    expect(files.size).toBe(0);
  });

  /** A scratch whose writes end only when told. */
  async function slowScratch() {
    const { folder } = scratchFolder();
    const scratch = await openScratch(folder, 1 << 20);
    const waiting: (() => void)[] = [];
    const { write } = scratch;
    scratch.write = async (data) => {
      await new Promise<void>((done) => waiting.push(done));
      return write(data);
    };
    setScratch(scratch, codec);
    return { waiting };
  }
  const aTask = () => new Promise((done) => setTimeout(done, 0));

  it('go one at a time however slowly the scratch writes', async () => {
    const { waiting } = await slowScratch();
    // A 32-byte source and six 32-byte steps: one past the budget.
    const photo = open('photo', 1, pixels(ODD()));
    const steps = Array.from({ length: 6 }, (_, k) => {
      const entry = withStep(photo, pixels(ODD()));
      photo.steps.delete(STEP.id);
      photo.steps.set(`step ${k}`, { ...entry, used: k });
      return photo.steps.get(`step ${k}`) as Entry;
    });
    setMemoryBudget(6 * 32);
    // The sweep that lets it go, then others while it is written.
    for (let sweep = 0; sweep < 4; sweep++) {
      trim();
      await aTask();
    }
    expect(waiting).toHaveLength(1);
    expect(steps.map(({ surface }) => surface !== null)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
    ]);
    waiting[0]();
    expect(await fileOf(steps[0].spill)).toBeTruthy();
    trim();
    await aTask();
    expect(waiting).toHaveLength(1);
  });

  it('still count while another step reads them, written or not', async () => {
    const { waiting } = await slowScratch();
    const photo = open('photo', 1, pixels(ODD()));
    const [first, second] = [0, 1].map((k) => {
      const entry = withStep(photo, pixels(ODD()));
      photo.steps.delete(STEP.id);
      photo.steps.set(`step ${k}`, { ...entry, used: k });
      return photo.steps.get(`step ${k}`) as Entry;
    });
    const read = first.surface as Surface;
    pin([read]);
    setMemoryBudget(2 * 32);
    trim();
    await aTask();
    expect(first.surface).toBeNull();
    // Read, it stays open: its 32 bytes are still held.
    trim();
    await aTask();
    expect(second.surface).toBeNull();
    unpin([read]);
    for (const done of waiting) done();
  });

  it('leave the scratch when their photo closes', async () => {
    const { folder, files } = scratchFolder();
    setScratch(await openScratch(folder, 1 << 20), codec);
    const old = open('old', 1, pixels(Float32Array.of(0.2, 0.4, 0.6, 1)));
    const entry = withStep(old, pixels(ODD()));
    open('new', 2, pixels(Float32Array.of(0, 0, 0, 0)));
    setMemoryBudget(1);
    trim();
    await fileOf(entry.spill);
    expect(files.size).toBe(2);
    drop(old);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(files.size).toBe(0);
  });
});

describe('a surface of many tiles', () => {
  /** A 4 × 4 surface cut at a side of 2: four tiles, each its own floats, one of them a color. */
  function quarters() {
    const tiles = [0, 1, 2].map((k) => {
      const floats = new Float32Array(16);
      for (let i = 0; i < 16; i++) floats[i] = k + i / 16;
      // A NaN with a payload, and −0, in each.
      new Uint32Array(floats.buffer)[5] = 0x7fc00000 + k;
      floats[6] = -0;
      return { picture: standPicture(floats, 2, 2) };
    });
    return tiledSurface(
      4,
      4,
      2,
      [...tiles, { color: [1.5, -0.5, 0.25, 1] as const }],
      device,
    );
  }

  it('cuts into tiles row by row, the edges short', () => {
    expect(() => tiledSurface(5, 3, 2, [], device)).toThrow(/cover/);
    const surface = tiledSurface(
      5,
      3,
      2,
      Array.from({ length: 6 }, () => ({ color: [0, 0, 0, 0] as const })),
      device,
    );
    // Colors hold nothing on the GPU.
    expect(surface.device).toBeNull();
  });

  it('spills a file a tile, none for a color, and comes back bit for bit', async () => {
    const { folder, files } = scratchFolder();
    const scratch = await openScratch(folder, 1 << 20);
    const surface = quarters();
    const { spilled, written } = spillSurface(surface, scratch, codec);
    await written;
    expect(files.size).toBe(3);
    expect(spilled.device).toBeNull();
    expect(spilled.tiles[3]).toEqual({ color: [1.5, -0.5, 0.25, 1] });
    const back = await unspillSurface(spilled, codec);
    expect(back).not.toBeNull();
    expect(back?.device).toBe(device);
    for (const index of [0, 1, 2]) {
      const was = surface.tiles[index] as { picture: Stand };
      const now = back?.tiles[index] as { picture: Stand };
      expect(bitsOf(now.picture.floats)).toEqual(bitsOf(was.picture.floats));
      expect([now.picture.width, now.picture.height]).toEqual([2, 2]);
    }
    // The color made again, every pixel of its tile.
    const color = back?.tiles[3] as { picture: Stand };
    expect([...color.picture.floats]).toEqual(
      Array.from({ length: 4 }, () => [1.5, -0.5, 0.25, 1]).flat(),
    );
  });

  it('counts in the budget, goes to the scratch whole and comes back', async () => {
    const { folder, files } = scratchFolder();
    setScratch(await openScratch(folder, 1 << 20), codec);
    const surface = quarters();
    const old = open('old', 1, pixels(Float32Array.of(0.2, 0.4, 0.6, 1)));
    const entry = withStep(old, surface);
    open('new', 2, pixels(Float32Array.of(0, 0, 0, 0)));
    // Three 2 × 2 tiles at 16 bytes a pixel, the color nothing, and the
    // newest photo's 16: fits.
    setMemoryBudget(3 * 64 + 16 + 16);
    trim();
    expect(entry.surface).toBe(surface);
    setMemoryBudget(1);
    trim();
    expect(entry.surface).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The step's three tiles and the source.
    expect(files.size).toBe(4);
    const node = await pixelsAt(old, 0, { live: () => true, status: () => {} });
    expect(node.surface.tiles).toHaveLength(4);
    const first = node.surface.tiles[0] as { picture: Stand };
    expect(bitsOf(first.picture.floats)).toEqual(
      bitsOf((surface.tiles[0] as { picture: Stand }).picture.floats),
    );
  });

  it('is let go at once when part of it cannot be read back', async () => {
    const { folder } = scratchFolder();
    const scratch = await openScratch(folder, 1 << 20);
    const { spilled, written } = spillSurface(quarters(), scratch, codec);
    await written;
    const tile = spilled.tiles[1] as {
      spill: { name: Promise<string | null> };
    };
    scratch.remove((await tile.spill.name) as string);
    made.pictures = 0;
    expect(await unspillSurface(spilled, codec)).toBeNull();
  });
});

describe('a lost device', () => {
  it('takes every picture on it from memory at once, and leaves the scratch', async () => {
    const { device: gpu } = standDevice();
    const { folder, files } = scratchFolder();
    setScratch(await openScratch(folder, 1 << 20), codec);
    const kept = open(
      'kept',
      1,
      standSurface(gpu, Float32Array.of(0.2, 0.4, 0.6, 1)),
    );
    const step = ODD();
    const entry = withStep(kept, standSurface(gpu, step));
    // On another device: stays.
    const other = open('other', 2, pixels(Float32Array.of(0, 0, 0, 0)));
    // The step went to the scratch once, and was read back since.
    setMemoryBudget(1);
    trim();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(files.size).toBe(2);
    const spilled = entry.spill;
    entry.surface = standSurface(gpu, step);
    kept.source = standSurface(gpu, Float32Array.of(0.2, 0.4, 0.6, 1));
    setMemoryBudget(1 << 20);

    deviceWasLost(gpu);
    expect(kept.source).toBeNull();
    expect(entry.surface).toBeNull();
    expect(other.source).not.toBeNull();
    expect(entry.spill).toBe(spilled);
    expect(files.size).toBe(2);

    // Back from the scratch, bit for bit, not computed (that would fail).
    made.pictures = 0;
    const node = await pixelsAt(kept, 0, {
      live: () => true,
      status: () => {},
    });
    expect(bitsOf(floatsOfStand(node.surface))).toEqual(bitsOf(step));
    expect(made.pictures).toBe(1);
    expect(node.surface.device).toBe(device);
  });

  it('is never what a photo’s source stays on, lost while the source is read back', async () => {
    const { device: gpu } = standDevice();
    const { folder } = scratchFolder();
    const scratch = await openScratch(folder, 1 << 20);
    const floats = ODD();
    // Read back onto whichever device is open, the first time not at once.
    let onto = gpu;
    let read = () => {};
    const waits = new Promise<void>((done) => {
      read = done;
    });
    setScratch(scratch, {
      ...codec,
      device: async () => onto,
      picture: async (...given) => {
        await waits;
        return codec.picture(...given);
      },
    });
    const photo = openWith(photos, 'photo', 1, standSurface(gpu, floats));
    // Let go to the scratch, then asked for again.
    setMemoryBudget(1);
    openWith(photos, 'newer', 2, standSurface(device, ODD()));
    trim();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(photo.source).toBeNull();
    const reading = sourceOf(photo);
    await new Promise((resolve) => setTimeout(resolve, 0));
    onto = device;
    deviceWasLost(gpu);
    read();
    // Whoever asked meets the lost device, and asks again.
    expect((await reading).device).toBe(gpu);
    const again = await sourceOf(photo);
    expect(again.device).toBe(device);
    expect(bitsOf(floatsOfStand(again))).toEqual(bitsOf(floats));
  });

  it('is never spilled from: its pictures are gone', async () => {
    const { device: gpu } = standDevice();
    const { folder, files } = scratchFolder();
    setScratch(await openScratch(folder, 1 << 20), codec);
    const old = open('old', 1, standSurface(gpu, ODD()));
    open('new', 2, pixels(ODD()));
    deviceWasLost(gpu);
    old.source = standSurface(gpu, ODD());
    setMemoryBudget(1);
    trim();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(old.source).toBeNull();
    expect(old.sourceSpill).toBeNull();
    expect(files.size).toBe(0);
  });
});
