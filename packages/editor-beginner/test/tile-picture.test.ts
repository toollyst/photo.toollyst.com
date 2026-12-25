import { describe, expect, test, vi } from 'vitest';

import {
  coverSide,
  isPlain,
  middleOf,
  type TilePictureDeps,
  TilePictures,
} from '../src/shared/lib/tile-picture';

const BOX = { width: 146, height: 64 };
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The size the engine gives for a longest side, rounded as it rounds. */
const scaledTo = (width: number, height: number, side: number) => {
  const scale = Math.min(1, side / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

describe('the small copy', () => {
  test.each([
    [6000, 4000],
    [4000, 6000],
    [640, 400],
    [10000, 100],
    [100, 10000],
    [147, 65],
    [1999, 1001],
  ])('%i × %i covers the box at its own pixels where it can', (w, h) => {
    const at = scaledTo(w, h, coverSide({ width: w, height: h }, BOX));
    const part = middleOf(at, BOX);
    if (w >= BOX.width && h >= BOX.height) {
      expect(part).toMatchObject(BOX);
    }
    // In the box's shape whatever the photo's, and inside the copy.
    expect(part.width / part.height).toBeCloseTo(BOX.width / BOX.height, 1);
    expect(part.x).toBeGreaterThanOrEqual(0);
    expect(part.y).toBeGreaterThanOrEqual(0);
    expect(part.x + part.width).toBeLessThanOrEqual(at.width);
    expect(part.y + part.height).toBeLessThanOrEqual(at.height);
  });

  test('one pixel is one pixel, never enlarged', () => {
    const one = { width: 1, height: 1 };
    expect(coverSide(one, BOX)).toBe(1);
    expect(middleOf(one, BOX)).toEqual({ x: 0, y: 0, ...one });
  });

  test('one color, or all clear, is plain', () => {
    expect(isPlain([9, 9, 9, 255, 9, 9, 9, 255])).toBe(true);
    expect(isPlain([9, 9, 9, 0, 80, 0, 0, 0])).toBe(true);
    expect(isPlain([9, 9, 9, 255, 40, 9, 9, 255])).toBe(false);
    // A clear half: what is on it shows.
    expect(isPlain([9, 9, 9, 255, 9, 9, 9, 0])).toBe(false);
  });
});

/** The pictures over a photo that is drawn by hand: `finish` ends a tile. */
function pictures(over: Partial<TilePictureDeps> = {}) {
  const drawing: string[] = [];
  let finish = (_: Blob | null) => {};
  const state = { busy: false, version: 'a' };
  const deps = {
    source: vi.fn(async () => new Blob(['small'])),
    draw: vi.fn(
      (_: Blob, id: string) =>
        new Promise<Blob | null>((resolve) => {
          drawing.push(id);
          finish = resolve;
        }),
    ),
    busy: () => state.busy,
    version: () => state.version,
    toUrl: vi.fn((_: Blob) => `blob:${drawing.at(-1)}`),
    forgetUrl: vi.fn(),
    ...over,
  };
  return {
    made: new TilePictures(deps),
    drawing,
    state,
    deps,
    finish: async (picture: Blob | null = new Blob(['tile'])) => {
      finish(picture);
      await settled();
    },
  };
}

describe('the pictures on the tiles', () => {
  test('one at a time, in view only, on one small copy', async () => {
    const { made, drawing, deps, finish } = pictures();
    made.open();
    for (const id of ['a', 'b', 'c']) made.see(id, BOX);
    await settled();
    expect(drawing).toEqual(['a']);
    // Scrolled away before its turn.
    made.unsee('b');
    await finish();
    expect(made.url('a')).toBe('blob:a');
    expect(drawing).toEqual(['a', 'c']);
    await finish();
    made.see('b', BOX);
    await settled();
    expect(drawing).toEqual(['a', 'c', 'b']);
    expect(deps.source).toHaveBeenCalledTimes(1);
  });

  test('wait while the photo is computed: at most the one being drawn is waited for', async () => {
    const { made, drawing, state, finish } = pictures();
    made.open();
    for (const id of ['a', 'b']) made.see(id, BOX);
    await settled();
    state.busy = true;
    await finish();
    expect(drawing).toEqual(['a']);
    state.busy = false;
    made.next();
    await settled();
    expect(drawing).toEqual(['a', 'b']);
  });

  test('nothing more is drawn once the sheet is closed, and what was stays', async () => {
    const { made, drawing, finish } = pictures();
    made.open();
    for (const id of ['a', 'b']) made.see(id, BOX);
    await settled();
    made.close();
    await finish();
    expect(drawing).toEqual(['a']);
    // The tiles gone and back: icons until it is known to be the same photo.
    made.hide();
    expect(made.url('a')).toBeNull();
    made.open();
    expect(made.url('a')).toBe('blob:a');
    made.see('a', BOX);
    await settled();
    expect(made.url('a')).toBe('blob:a');
    expect(drawing).toEqual(['a']);
  });

  test('a changed photo is drawn anew when the sheet opens again, not before', async () => {
    const { made, drawing, state, deps, finish } = pictures();
    made.open();
    made.see('a', BOX);
    await settled();
    await finish();
    state.version = 'b';
    made.next();
    expect(made.url('a')).toBe('blob:a');
    made.close();
    made.open();
    expect(made.url('a')).toBeNull();
    expect(deps.forgetUrl).toHaveBeenCalledWith('blob:a');
    made.see('a', BOX);
    await settled();
    expect(drawing).toEqual(['a', 'a']);
    expect(deps.source).toHaveBeenCalledTimes(2);
  });

  test('a photo changed while they show is drawn anew, each picture there until its next', async () => {
    const { made, drawing, state, deps, finish } = pictures();
    made.open();
    for (const id of ['a', 'b']) made.see(id, BOX);
    await settled();
    await finish();
    await finish();
    // Computed again, and the same: nothing to draw.
    made.renew();
    await settled();
    expect(drawing).toEqual(['a', 'b']);
    state.version = 'b';
    state.busy = true;
    made.renew();
    expect(made.url('a')).toBe('blob:a');
    state.busy = false;
    made.renew();
    await settled();
    expect([made.url('a'), made.url('b')]).toEqual(['blob:a', 'blob:b']);
    expect(deps.forgetUrl).not.toHaveBeenCalled();
    await finish();
    await finish();
    expect(drawing).toEqual(['a', 'b', 'a', 'b']);
    expect(vi.mocked(deps.forgetUrl).mock.calls.flat()).toEqual([
      'blob:a',
      'blob:b',
    ]);
    expect(deps.source).toHaveBeenCalledTimes(2);
  });

  test('one that couldn’t be drawn keeps its icon, the next is drawn, and it is tried again', async () => {
    const { made, drawing, finish } = pictures();
    made.open();
    for (const id of ['a', 'b']) made.see(id, BOX);
    await settled();
    await finish(null);
    expect(made.url('a')).toBeNull();
    expect(drawing).toEqual(['a', 'b']);
    await finish();
    expect(made.url('b')).toBe('blob:b');
    made.close();
    made.open();
    made.see('a', BOX);
    await settled();
    expect(drawing).toEqual(['a', 'b', 'a']);
  });

  test('a rejection is a failure like any other', async () => {
    const draw = vi.fn(async (_: Blob, id: string) => {
      if (id === 'a') throw new Error('the worker stopped');
      return new Blob([id]);
    });
    const { made } = pictures({ draw, toUrl: () => 'blob:drawn' });
    made.open();
    for (const id of ['a', 'b']) made.see(id, BOX);
    await settled();
    expect(made.url('a')).toBeNull();
    expect(made.url('b')).toBe('blob:drawn');
  });

  test('a plain photo, or one that can’t be read: every tile keeps its icon', async () => {
    for (const source of [
      async () => null,
      async () => {
        throw new Error('not computed');
      },
    ]) {
      const { made, drawing } = pictures({ source });
      made.open();
      for (const id of ['a', 'b']) made.see(id, BOX);
      await settled();
      expect(drawing).toEqual([]);
      expect(made.url('a')).toBeNull();
    }
  });

  test('let go of while one is drawn: it isn’t kept', async () => {
    const { made, deps, finish } = pictures();
    made.open();
    made.see('a', BOX);
    await settled();
    made.close();
    made.clear();
    await finish();
    expect(made.url('a')).toBeNull();
    expect(deps.toUrl).not.toHaveBeenCalled();
  });
});
