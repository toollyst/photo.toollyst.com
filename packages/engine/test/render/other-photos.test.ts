import { afterEach, describe, expect, it } from 'vitest';

import { shownPixels } from '../../src/render/pipeline';
import { type PhotoState, photos } from '../../src/render/state';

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
