import type { PartReport } from '@photo/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useShownPart } from '../../src/entities/photo';
import { showPart } from '../../src/entities/photo/model/shown-part';

/*
 * What a dense screen shows at 100 % comes a piece at a time: each is laid
 * over what showed there before, which stays until its own piece comes
 * (S-26).
 */

/** Pixels as letters: what each was drawn from. */
class Letters {
  rows: string[][];
  closed = false;
  /** How many pixels were written on it. */
  written = 0;
  constructor(
    readonly width: number,
    readonly height: number,
    letter = '.',
  ) {
    this.rows = Array.from({ length: height }, () =>
      Array.from({ length: width }, () => letter),
    );
  }
  close() {
    this.closed = true;
  }
  getContext() {
    const lay = (
      x: number,
      y: number,
      w: number,
      h: number,
      at: (i: number, j: number) => string,
    ) => {
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          if (this.rows[y + j]?.[x + i] === undefined) continue;
          this.rows[y + j][x + i] = at(i, j);
          this.written++;
        }
      }
    };
    return {
      clearRect: (x: number, y: number, w: number, h: number) =>
        lay(x, y, w, h, () => '.'),
      drawImage: (from: Letters, x: number, y: number) =>
        lay(x, y, from.width, from.height, (i, j) => from.rows[j][i]),
    };
  }
}

beforeEach(() => vi.stubGlobal('OffscreenCanvas', Letters));
afterEach(() => {
  vi.unstubAllGlobals();
  useShownPart.setState({}, true);
});

const whole = { width: 60, height: 40 };
const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
});

/** A part of the picture made from `chain`, its letters that. */
const part = (
  chain: string,
  at: ReturnType<typeof box>,
  piece?: PartReport['piece'],
): PartReport => ({
  key: 'step',
  chain,
  whole,
  piece,
  ...at,
  picture: new Letters(at.width, at.height, chain) as unknown as ImageBitmap,
});
/** What the stage draws: the picture, and the piece that came last in its place. */
const shown = () => {
  const now = useShownPart.getState().photo;
  const picture = now.picture as unknown as Letters;
  const latest = now.latest?.picture as unknown as Letters | undefined;
  const drawn = new Letters(picture.width, picture.height);
  drawn.getContext().drawImage(picture, 0, 0);
  if (now.latest && latest) {
    expect(latest.closed).toBe(false);
    const { x, y } = now.latest;
    drawn.getContext().drawImage(latest, x - now.x, y - now.y);
  }
  return { now, picture, latest, text: drawn.rows.map((row) => row.join('')) };
};

const of = box(10, 10, 8, 4);
const middle = box(12, 11, 4, 2);

describe('a part of the photo shown a piece at a time', () => {
  it('is all of it once the last is there, and has gaps until then', () => {
    showPart('photo', part('a', middle, { of, last: false }));
    expect(shown().now).toMatchObject({ ...of, chain: 'a', there: [middle] });
    expect(shown().text).toEqual([
      '........',
      '..aaaa..',
      '..aaaa..',
      '........',
    ]);
    showPart('photo', part('a', box(10, 10, 8, 1), { of, last: false }));
    showPart('photo', part('a', box(10, 13, 8, 1), { of, last: false }));
    showPart('photo', part('a', box(10, 11, 2, 2), { of, last: false }));
    expect(shown().now.there).toHaveLength(4);
    showPart('photo', part('a', box(16, 11, 2, 2), { of, last: true }));
    expect(shown().now.there).toBeUndefined();
    expect(shown().text.join('')).toBe('a'.repeat(32));
  });

  it('keeps what showed round the next value’s middle', () => {
    showPart('photo', part('a', of));
    showPart('photo', part('b', middle, { of, last: false }));
    expect(shown().now).toMatchObject({ chain: 'b', ...of });
    expect(shown().now.there).toBeUndefined();
    expect(shown().text).toEqual([
      'aaaaaaaa',
      'aabbbbaa',
      'aabbbbaa',
      'aaaaaaaa',
    ]);
    const { picture, latest } = shown();
    const { written } = picture;
    showPart('photo', part('c', middle, { of, last: false }));
    expect(shown().now.there).toBeUndefined();
    expect(shown().text[1]).toBe('aaccccaa');
    // Only the middle is another: what is round it isn't written anew.
    expect(shown().picture).toBe(picture);
    expect(picture.written).toBe(written);
    expect(latest?.closed).toBe(true);
  });

  it('lets the last piece in as another place has one, and the very last', () => {
    showPart('photo', part('a', middle, { of, last: false }));
    const first = shown().latest;
    showPart('photo', part('a', box(10, 10, 8, 1), { of, last: false }));
    expect(first?.closed).toBe(true);
    expect(shown().text.slice(0, 2)).toEqual(['aaaaaaaa', '..aaaa..']);
    const second = shown().latest;
    showPart('photo', part('a', box(10, 13, 8, 1), { of, last: true }));
    expect(second?.closed).toBe(true);
    expect(shown().latest).toBeUndefined();
    expect(shown().text[3]).toBe('aaaaaaaa');
  });

  it('keeps what of it is still seen when the view moves', () => {
    showPart('photo', part('a', of));
    const moved = box(13, 10, 8, 4);
    const next = box(15, 11, 4, 2);
    showPart('photo', part('a', next, { of: moved, last: false }));
    expect(shown().now).toMatchObject(moved);
    expect(shown().now.there).toEqual([box(13, 10, 5, 4), next]);
    expect(shown().text).toEqual([
      'aaaaa...',
      'aaaaaa..',
      'aaaaaa..',
      'aaaaa...',
    ]);
  });

  it('goes for a picture of all that is seen, and for another step’s', () => {
    showPart('photo', part('a', middle, { of, last: false }));
    showPart('photo', part('b', of));
    expect(shown().now.there).toBeUndefined();
    expect(shown().text.join('')).toBe('b'.repeat(32));
    showPart('photo', {
      ...part('c', middle, { of, last: false }),
      key: 'another',
    });
    expect(shown().now.there).toEqual([middle]);
    expect(shown().text[0]).toBe('........');
  });
});
