import { afterEach, describe, expect, it } from 'vitest';

import { setMemoryBudget, trim } from '../../src/render/cache';
import type { StepJob } from '../../src/render/protocol';
import { type PhotoState, photos } from '../../src/render/state';
import { standDevice, standSurface } from './stand-ins';

/*
 * The trim lets photos go, oldest first, and one another photo reads
 * only when nothing else is left to let go; their smaller copies last. Pictures are stand-ins: the trim only reads their size and the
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

  it('lets a photo another photo places go last, past every other', () => {
    const placed = open('placed', 1);
    const other = open('other', 2);
    open('collage', 3, [placing('step', 'placed')]);
    // Room for two photos: the one nothing reads goes.
    setMemoryBudget(2 * 10 * 10 * 16);
    trim();
    expect(other.source).toBeNull();
    expect(placed.source).not.toBeNull();
    // Room for one: it goes too (read back, or its rows read off the
    // scratch, when it is read); the newest stays.
    setMemoryBudget(1);
    trim();
    expect(placed.source).toBeNull();
    expect(photos.get('collage')?.source).not.toBeNull();
  });

  it("keeps a photo's smaller copy past its source, and lets it go last", () => {
    // The copy is a ninth of the source here, as at 24 MP.
    const small = () => standSurface(device, new Float32Array(48), 3, 4);
    const shot = open('shot', 1);
    shot.proxy = small();
    const read = open('read', 2);
    read.proxy = small();
    open('merge', 3, [placing('step', 'read')]);
    // Room for the newest photo and the copies: every source but its goes,
    // and both copies stay, for the previews that read them.
    setMemoryBudget(10 * 10 * 16 + 2 * 3 * 4 * 16);
    trim();
    expect(shot.source).toBeNull();
    expect(read.source).toBeNull();
    expect(shot.proxy).not.toBeNull();
    expect(read.proxy).not.toBeNull();
    // Room for less: the copies go too, the least recently used first.
    setMemoryBudget(10 * 10 * 16 + 3 * 4 * 16);
    trim();
    expect(shot.proxy).toBeNull();
    expect(read.proxy).not.toBeNull();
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
    setMemoryBudget(2 * 10 * 10 * 16);
    trim();
    expect(other.source).toBeNull();
    expect(read.source).not.toBeNull();
  });
});
