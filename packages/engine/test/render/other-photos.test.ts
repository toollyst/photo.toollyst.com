import { afterEach, describe, expect, it } from 'vitest';
import { computeWith, shownPixels } from '../../src/render/pipeline';
import type { StepJob } from '../../src/render/protocol';
import { NO_SETTINGS, type PhotoState, photos } from '../../src/render/state';
import { standDevice, standSurface } from './stand-ins';

const { device } = standDevice();

/*
 * RT-46: another photo a step reads (an image layer, a PDF's pages) that
 * fails to compute is an error, never an empty picture or a page left
 * out. Only a photo that is not open reads as nothing (the photos that
 * combined it redraw without it, as the editor asks when it closes).
 */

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

afterEach(() => photos.clear());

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
    chains: ['edited'],
    reports: new Map(),
    computing: new Map([['edited', computing]]),
    final: { chain: 'edited', surface: null },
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
