import { afterEach, describe, expect, it } from 'vitest';

import {
  letGoOf,
  pin,
  setMemoryBudget,
  trim,
  unpin,
} from '../../src/render/cache';
import type { StepJob } from '../../src/render/protocol';
import { type PhotoState, photos } from '../../src/render/state';

/*
 * The trim lets whole photos go, oldest first, but never one another photo
 * reads. Bitmaps are stand-ins: the trim only reads their size and the sweep
 * closes them.
 */

const bitmap = () =>
  ({ width: 10, height: 10, close() {} }) as unknown as ImageBitmap;

function open(id: string, used: number, jobs: StepJob[] = []): PhotoState {
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source: bitmap(),
    decoding: null,
    size: { width: 10, height: 10 },
    proxy: null,
    previews: new Map(),
    wake: null,
    revision: 0,
    jobs,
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

/** An image layer that places `photoId`. */
const placing = (id: string, photoId: string): StepJob => ({
  id,
  enabled: true,
  layers: [{ id: 'image', kind: 'image', props: { photos: [photoId] } }],
});

afterEach(() => {
  photos.clear();
  setMemoryBudget(1024 * 1024 * 1024);
});

describe('trim', () => {
  it('lets the oldest photo go when nothing reads it', () => {
    const old = open('old', 1);
    const newest = open('new', 2);
    setMemoryBudget(1);
    trim();
    expect(old.source).toBeNull();
    expect(newest.source).not.toBeNull();
  });

  it('keeps a photo another photo places', () => {
    const placed = open('placed', 1);
    open('collage', 3, [placing('step', 'placed')]);
    setMemoryBudget(1);
    trim();
    expect(placed.source).not.toBeNull();
  });

  it('keeps a photo another photo reads through what it clips by', () => {
    const other = open('other', 1);
    const read = open('read', 2);
    open('clipped', 3, [
      {
        id: 'step',
        enabled: true,
        layers: [
          {
            id: 'fill',
            kind: 'fill',
            props: { mask: 'layer', maskLayer: 'clip' },
          },
        ],
        clips: { clip: [placing('clip', 'read')] },
      },
    ]);
    setMemoryBudget(1);
    trim();
    expect(other.source).toBeNull();
    expect(read.source).not.toBeNull();
  });
});

describe('pixels one piece of work owns', () => {
  /** Pixels that say whether they were closed. */
  const own = () => {
    let closed = 0;
    const bitmap = {
      width: 10,
      height: 10,
      close: () => {
        closed++;
      },
    } as unknown as ImageBitmap;
    return { bitmap, closed: () => closed };
  };
  const swept = () => new Promise((done) => setTimeout(done, 5));

  it('close at once when nothing reads them', () => {
    const { bitmap, closed } = own();
    letGoOf(bitmap);
    expect(closed()).toBe(1);
  });

  it('stay open for a model that goes on reading them, and close after it', async () => {
    const { bitmap, closed } = own();
    // Two asks of it, as a model's tiles for the copy and the full size.
    pin([bitmap, bitmap]);
    letGoOf(bitmap);
    await swept();
    unpin([bitmap]);
    await swept();
    expect(closed()).toBe(0);
    unpin([bitmap]);
    await swept();
    expect(closed()).toBe(1);
  });
});
