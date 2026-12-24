import { developRawEdit, setToolProp } from '@photo/doc';
import { packRawPixels, rawGain } from '@photo/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Photo } from '../../src/entities/photo';

/*
 * When a RAW's camera data is read, by whom it is waited for, and what is
 * let go of again.
 */

const { reads, asset } = vi.hoisted(() => ({
  /** The files being read, each until it is told how it went. */
  reads: [] as {
    file: File;
    done: (blob?: Blob) => void;
    fail: (error: Error) => void;
  }[],
  asset: vi.fn(),
}));
vi.mock('../../src/shared/lib/raw', () => {
  class RawFileGone extends Error {}
  return {
    RawFileGone,
    rawCameraData: (file: File) =>
      new Promise<Blob>((resolve, reject) => {
        reads.push({
          file,
          done: (blob = new Blob([file.name])) => resolve(blob),
          fail: reject,
        });
      }),
  };
});
vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));
vi.mock('@photo/engine', async (actual) => ({
  ...(await actual<typeof import('@photo/engine')>()),
  renderEngine: { asset },
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { setPhotoOrigin } = await import(
  '../../src/entities/photo/model/origins'
);
const { addAsset, assetBlob } = await import(
  '../../src/entities/photo/model/assets'
);
const {
  cameraData,
  cameraGain,
  lookAtCameraData,
  readCameraDataAgain,
  withCameraData,
} = await import('../../src/entities/photo/model/camera-data');
const { RawFileGone } = await import('../../src/shared/lib/raw');

const store = () => usePhotoStore.getState();

function open(name: string) {
  const photo = {
    id: name,
    name,
    source: { blob: new Blob(), url: '', thumbUrl: '', width: 10, height: 10 },
    steps: [],
    groups: {},
    selection: { kind: 'output' },
    createdAt: 0,
    updatedAt: 0,
  } as unknown as Photo;
  setPhotoOrigin(name, { kind: 'file', file: new File([name], name) });
  usePhotoStore.setState(({ photos, order }) => ({
    photos: { ...photos, [name]: photo },
    order: [...order, name],
  }));
}
/** The names of the files whose reading began, in turn. */
const begun = () => reads.map(({ file }) => file.name);
/** Everything under way gone on. */
const settle = () => new Promise((resolve) => setTimeout(resolve));
const calculating = (on: boolean) =>
  usePhotoStore.setState({ computing: on ? { a: true } : {} });
/** Looks at a photo as the panel does, once its data is read. */
async function lookThrough(name: string) {
  const before = reads.length;
  const leave = lookAtCameraData(name);
  await settle();
  const started = reads.length > before;
  if (started) reads.at(-1)?.done();
  await settle();
  leave();
  return started;
}

beforeEach(() => {
  calculating(false);
});
afterEach(async () => {
  for (const { done } of reads) done();
  await settle();
  for (const id of [...store().order]) {
    usePhotoStore.setState(({ photos }) => ({
      photos: { ...photos, [id]: { ...photos[id], source: {} } as Photo },
    }));
    store().removePhoto(id);
  }
  await settle();
  reads.length = 0;
  asset.mockClear();
});

describe('a RAW’s camera data', () => {
  it('is read once a photo looked at is still, and again only for what waits', async () => {
    open('a.arw');
    calculating(true);
    lookAtCameraData('a.arw');
    await settle();
    expect(begun()).toEqual([]);
    calculating(false);
    await settle();
    expect(begun()).toEqual(['a.arw']);
    const waiting = cameraData('a.arw');
    reads[0].done();
    const linear = await waiting;
    expect(linear && (await assetBlob(linear)?.text())).toBe('a.arw');
    expect(await cameraData('a.arw')).toBe(linear);
    expect(begun()).toEqual(['a.arw']);
  });

  it('one at a time; one left before its turn is passed by, one under way is kept', async () => {
    for (const name of ['a.arw', 'b.arw', 'c.arw']) open(name);
    const leaveA = lookAtCameraData('a.arw');
    leaveA();
    const leaveB = lookAtCameraData('b.arw');
    await settle();
    leaveB();
    lookAtCameraData('c.arw');
    await settle();
    expect(begun()).toEqual(['a.arw']);
    reads[0].done();
    await settle();
    expect(begun()).toEqual(['a.arw', 'c.arw']);
    expect(await cameraData('a.arw')).toBeTruthy();
    expect(begun()).toHaveLength(2);
  });

  it('is read for what waits though the person has gone on, before what is looked at', async () => {
    for (const name of ['a.arw', 'b.arw', 'c.arw']) open(name);
    lookAtCameraData('a.arw');
    await settle();
    const leaveB = lookAtCameraData('b.arw');
    const auto = cameraData('b.arw');
    leaveB();
    lookAtCameraData('c.arw');
    // Calculating keeps only what is read ahead.
    calculating(true);
    reads[0].done();
    await settle();
    expect(begun()).toEqual(['a.arw', 'b.arw']);
    reads[1].done();
    expect(await auto).toBeTruthy();
    await settle();
    expect(begun()).toHaveLength(2);
    calculating(false);
    await settle();
    expect(begun()).toEqual(['a.arw', 'b.arw', 'c.arw']);
  });

  it('of photos left as they were, the last three looked at are kept', async () => {
    const names = ['a.arw', 'b.arw', 'c.arw', 'd.arw'];
    for (const name of names) open(name);
    for (const name of names) expect(await lookThrough(name)).toBe(true);
    for (const name of ['b.arw', 'c.arw', 'd.arw']) {
      expect(await lookThrough(name), name).toBe(false);
    }
    // One an agent asked for (it may have proposed it) stays with them.
    await cameraData('b.arw');
    // The first went, and its reading again lets the oldest go.
    expect(asset).toHaveBeenCalledWith(expect.any(String), null);
    expect(await lookThrough('a.arw')).toBe(true);
    open('e.arw');
    expect(await lookThrough('e.arw')).toBe(true);
    expect(await lookThrough('b.arw')).toBe(false);
    expect(await lookThrough('c.arw')).toBe(true);
  });

  it('never goes while something works with it, or a step or the history has it', async () => {
    const names = ['a.arw', 'b.arw', 'c.arw', 'd.arw', 'e.arw', 'f.arw'];
    for (const name of names) open(name);
    // a: developed, and that undone. b: Auto at work.
    await lookThrough('a.arw');
    const linear = await cameraData('a.arw');
    store().edit('a.arw', (photo) =>
      developRawEdit(photo, linear, { exposure: 1 }),
    );
    store().undo('a.arw');
    let finish = () => {};
    const work = withCameraData('b.arw', async () => {
      const read = await cameraData('b.arw');
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return read && assetBlob(read);
    });
    await settle();
    reads.at(-1)?.done();
    for (const name of names.slice(2)) await lookThrough(name);
    expect(linear && assetBlob(linear)).toBeTruthy();
    finish();
    expect(await work).toBeTruthy();
    await settle();
    // Done with: b was never looked at, so it goes first.
    expect(await lookThrough('d.arw')).toBe(false);
    expect(await lookThrough('b.arw')).toBe(true);
  });

  it('says why it could not be read, and is read again when asked', async () => {
    open('a.arw');
    lookAtCameraData('a.arw');
    await settle();
    reads[0].fail(new RawFileGone('gone'));
    await settle();
    lookAtCameraData('a.arw');
    await settle();
    expect(begun()).toHaveLength(1);
    readCameraDataAgain('a.arw');
    await settle();
    expect(begun()).toHaveLength(2);
    reads[1].fail(new Error('No decoder.'));
    await settle();
    const asked = cameraData('a.arw');
    await settle();
    reads[2].done();
    expect(await asked).toBeTruthy();
    // What waits hears of a failure.
    open('b.arw');
    const failing = cameraData('b.arw');
    await settle();
    reads[3].fail(new Error('No decoder.'));
    await expect(failing).rejects.toThrow('camera data couldn’t be read');
  });

  it('goes with its last photo, and one not a RAW has none', async () => {
    open('a.jpg');
    expect(await cameraData('a.jpg')).toBeNull();
    lookAtCameraData('a.jpg');
    open('b.arw');
    await lookThrough('b.arw');
    const linear = (await cameraData('b.arw')) ?? '';
    store().removePhoto('b.arw');
    expect(assetBlob(linear)).toBeNull();
    // Closed while it was read: nothing is left of it.
    open('c.arw');
    lookAtCameraData('c.arw');
    await settle();
    store().removePhoto('c.arw');
    asset.mockClear();
    reads.at(-1)?.done();
    await settle();
    expect(asset).toHaveBeenLastCalledWith(expect.any(String), null);
  });

  it('is what its own Camera RAW draws, without reading', async () => {
    open('a.arw');
    const linear = addAsset(new Blob(['kept']));
    store().edit('a.arw', (photo) => developRawEdit(photo, linear, {}));
    store().edit('a.arw', (photo) =>
      setToolProp(photo, {
        toolId: 'layer:adjust',
        path: 'layer.contrast',
        value: 5,
        others: [],
      }),
    );
    expect(await cameraData('a.arw')).toBe(linear);
    lookAtCameraData('a.arw');
    await settle();
    expect(begun()).toEqual([]);
  });
});

describe('its automatic gain', () => {
  it('is that of all its pixels, or nearly on a large one', async () => {
    const scene = (width: number, height: number) => {
      const data = new Uint16Array(width * height * 3);
      for (let i = 0; i < data.length; i++) {
        data[i] = 4000 + ((i * 7919) % 26000) + (i % 1009 === 0 ? 30000 : 0);
      }
      return { width, height, data };
    };
    const small = scene(40, 30);
    const kept = addAsset(new Blob([packRawPixels(small)]));
    expect(await cameraGain(kept)).toBe(rawGain(small));
    const large = scene(2000, 1500);
    const read = addAsset(new Blob([packRawPixels(large)]));
    const gain = await cameraGain(read);
    expect(Math.abs(gain / rawGain(large) - 1)).toBeLessThan(0.02);
    expect(cameraGain(read)).toBe(cameraGain(read));
  });
});
