import { afterEach, describe, expect, it, vi } from 'vitest';
import { shotsLinedUp } from '../../src/layers/stack/line-up';
import { alignerOnFiles, keepWarpsFound } from '../../src/render/files';
import type { Picture } from '../../src/render/gpu/picture';
import { aligner } from '../../src/stack/align';

/*
 * A merge's shots lined up and remembered by their pictures: unedited
 * photos of one camera (each its own source, all of one size) each get
 * their own warp, the preview's warps serve the full-size pass, and shots
 * known are not read again; all the very warps `aligner` finds.
 */

const W = 96;
const H = 64;

/** A shot of the scene moved by `dx`: its gray copy, as read off the GPU. */
function gray(dx: number) {
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      out[y * W + x] =
        0.5 +
        0.3 * Math.sin((x + dx) / 7) * Math.cos(y / 11) +
        0.1 * Math.sign(Math.sin((x + dx) / 23 + y / 19));
    }
  }
  return out;
}

/** Pictures standing in for the GPU's, their gray copies, and the reads. */
const copies = new Map<Picture, Float32Array>();
const read = vi.fn(async (picture: Picture) => {
  const copy = copies.get(picture);
  if (!copy) throw new Error('No such picture.');
  return copy.slice();
});
function picture(dx: number, width = W, height = H): Picture {
  const made = { texture: null as never, width, height };
  copies.set(made, gray(dx));
  return made;
}

const lineUp = async (reference: Picture, shots: Picture[]) => {
  const lined = shotsLinedUp(reference, W, H, read);
  return Promise.all(shots.map(async (shot) => (await lined(shot))()));
};

const MOVES = [2, -1.5, 3, 0.5];
const want = MOVES.map((dx) => aligner(gray(0), W, H)(gray(dx)));

afterEach(() => {
  keepWarpsFound(false);
  keepWarpsFound(true);
  read.mockClear();
  vi.restoreAllMocks();
});

describe('A merge’s shots lined up', () => {
  it('each unedited shot of one size its own warp, found once', async () => {
    const reference = picture(0);
    const shots = MOVES.map((dx) => picture(dx));
    expect(await lineUp(reference, shots)).toEqual(want);
    expect(read).toHaveBeenCalledTimes(5);
    // Again: nothing is read, the same warps.
    expect(await lineUp(reference, shots)).toEqual(want);
    expect(read).toHaveBeenCalledTimes(5);
    // The shots the other way round: never one's warp for another.
    expect(await lineUp(reference, [...shots].reverse())).toEqual(
      [...want].reverse(),
    );
    // One shot edited (another picture): it alone is read.
    const edited = [shots[0], picture(1), ...shots.slice(2)];
    const [, warp] = await lineUp(reference, edited);
    expect(warp).toEqual(aligner(gray(0), W, H)(gray(1)));
    expect(warp).not.toEqual(want[1]);
    // The reference's own copy with it, for the workers.
    expect(read).toHaveBeenCalledTimes(7);
  });

  it('full size after the preview: other pictures, the same warps', async () => {
    const small = MOVES.map((dx) => picture(dx, 2048, 1365));
    const large = MOVES.map((dx) => picture(dx, 6000, 4000));
    expect(await lineUp(picture(0, 2048, 1365), small)).toEqual(want);
    expect(await lineUp(picture(0, 6000, 4000), large)).toEqual(want);
  });

  it('another reference: the shots’ copies are lined up with it', async () => {
    const shots = MOVES.map((dx) => picture(dx));
    await lineUp(picture(0), shots);
    expect(await lineUp(picture(5), shots)).toEqual(
      MOVES.map((dx) => aligner(gray(5), W, H)(gray(dx))),
    );
  });

  it('a bench’s first: a shot given twice is read and lined up twice', async () => {
    keepWarpsFound(false);
    const reference = picture(0);
    const shot = picture(2);
    expect(await lineUp(reference, [shot, shot])).toEqual([want[0], want[0]]);
    expect(await lineUp(reference, [shot])).toEqual([want[0]]);
    expect(read).toHaveBeenCalledTimes(5);
    keepWarpsFound(true);
    await alignerOnFiles(gray(0), W, H)(gray(2));
  });
});
