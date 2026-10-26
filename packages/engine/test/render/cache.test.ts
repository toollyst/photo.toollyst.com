import { afterEach, describe, expect, it } from 'vitest';

import { setMemoryBudget, trim } from '../../src/render/cache';
import type { StepJob } from '../../src/render/protocol';
import { type PhotoState, photos } from '../../src/render/state';
import { standDevice, standSurface } from './stand-ins';

/*
 * The trim lets whole photos go, oldest first, but never one another photo
 * reads. Pictures are stand-ins: the trim only reads their size and the
 * sweep closes them.
 */

const { device } = standDevice();
const surface = () => standSurface(device, new Float32Array(400), 10, 10);

function open(id: string, used: number, jobs: StepJob[] = []): PhotoState {
  const photo = {
    blob: new Blob(),
    sourceType: 'image/png',
    source: surface(),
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
