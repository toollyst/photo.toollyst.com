import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdgeView } from '../../../src/selection/edge';
import { softened } from '../../../src/selection/edging/edged';
import { finish } from '../../../src/selection/edging/plane';
import type { EdgeLook } from '../../../src/selection/edging/seen-at';
import {
  type EdgePaint,
  paintSeen,
  seenWhole,
} from '../../../src/selection/edging/views';
import {
  type EdgePaintJob,
  type EdgeShown,
  Edging,
} from '../../../src/selection-worker/edging';
import { Painting } from '../../../src/selection-worker/painting';
import { HAIR, hairAlpha, inCells } from './scenes';

/*
 * All of the photo, small, under the views of an edge: what of it is newly
 * on the stage is covered by that until a view is drawn there.
 */

const { width: W, height: H } = HAIR;
const SIZE = { width: W, height: H };
const first = new Uint8Array(inCells(hairAlpha(), W, H));
const SMALL = { width: W / 4, height: H / 4 };
const WHITE = [255, 255, 255] as const;

/** Some of the photo, at its own pixels; and all of it. */
const PART: EdgeView = {
  width: 90,
  height: 60,
  left: -120,
  top: -80,
  scaleX: 1,
  scaleY: 1,
  line: 2,
};
const ALL: EdgeView = { ...PART, width: W, height: H, left: 0, top: 0 };

const lookOf = (look: Partial<EdgeLook> = {}): EdgeShown => ({
  kind: 'look',
  look: {
    specks: 0,
    even: 0,
    radius: 0,
    contrast: 0,
    move: 0,
    strokes: [],
    feather: 0,
    invert: false,
    ...look,
  },
});

/** A canvas that says what was last put on it. */
const canvas = () => {
  const on = { width: 0, height: 0, put: null as Uint8ClampedArray | null };
  return Object.assign(on, {
    getContext: () => ({
      putImageData: ({ data }: { data: Uint8ClampedArray }) => {
        on.put = data;
      },
    }),
  });
};

/** What covers a mask made that small. */
const small = (mask: Uint8Array, as: EdgePaint = 'black') =>
  paintSeen(
    seenWhole(mask, SIZE, {
      ...SMALL,
      left: 0,
      top: 0,
      scaleX: 1 / 4,
      scaleY: 1 / 4,
      line: 2,
    }),
    as,
    WHITE,
  );

const same = (one: Uint8ClampedArray | null, other: Uint8ClampedArray) =>
  !!one && one.every((value, i) => value === other[i]);

describe('all of a photo under the views of its edge', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(readonly data: Uint8ClampedArray) {}
      },
    );
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => ({
          fillRect() {},
          getImageData: () => ({ data: [0, 0, 0, 255] }),
        });
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  /** A surface over a photo whose edge is kept, its whole mask not there yet. */
  function surface() {
    const edging = new Edging();
    edging.keep(1, {
      name: 'one',
      first,
      tiles: new Map(),
      names: new Map(),
      laid: 0,
      at: { x: 0, y: 0 },
      ...SIZE,
    });
    const painting = new Painting();
    const canvases = [canvas(), canvas(), canvas()];
    painting.open(1, canvases as unknown as OffscreenCanvas[]);
    const show = (
      name: string,
      shown: EdgeShown,
      { view = PART, as = 'black' }: Partial<EdgePaintJob> = {},
    ) => {
      const job: EdgePaintJob = {
        shown,
        view,
        as,
        color: 'white',
        under: { name, ...SMALL },
      };
      return finish(painting.edge(1, 0, edging, 1, job, () => undefined));
    };
    return { edging, show, under: canvases[2] };
  }

  it('is there with the first view, of the edge before it was refined, its whole mask still on its way', () => {
    const { show, under } = surface();
    expect(show('one', lookOf({ move: 2 }))).toBe(true);
    expect(same(under.put, small(first))).toBe(true);
  });

  it('is as soft as the edge is, and the other way round with it', () => {
    const { show, under } = surface();
    show('one', lookOf({ feather: 24, invert: true }));
    const part = { data: first, x: 0, y: 0, ...SIZE, of: SIZE };
    const soft = small(finish(softened(part, 24, true)));
    let most = 0;
    for (let p = 3; p < soft.length; p += 4) {
      most = Math.max(most, Math.abs(soft[p] - (under.put?.[p] ?? 0)));
    }
    expect(most).toBeLessThanOrEqual(5);
  });

  it('goes with the view when that is another, the whole mask still on its way', () => {
    const { show, under } = surface();
    show('cover', lookOf(), { as: 'cover' });
    show('black', lookOf());
    expect(same(under.put, small(first))).toBe(true);
    show('mask', lookOf(), { as: 'mask' });
    expect(same(under.put, small(first, 'mask'))).toBe(true);
  });

  it('is of the whole mask once that is there, and stays that under a hand', () => {
    const { edging, show, under } = surface();
    show('one', lookOf());
    const whole = first.map((value) => value >> 1);
    edging.whole(1, whole);
    show('two', { kind: 'whole' });
    expect(same(under.put, small(whole))).toBe(true);
    show('three', lookOf({ move: 3 }));
    expect(same(under.put, small(whole))).toBe(true);
  });

  it('is not made while a view has all of it', () => {
    const { show, under } = surface();
    show('one', lookOf(), { view: ALL });
    expect(under.put).toBeNull();
    show('two', lookOf());
    expect(under.put).not.toBeNull();
  });
});
