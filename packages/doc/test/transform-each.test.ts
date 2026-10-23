import { applyAffine, placementAffine } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  type PhotoDocument,
  placedBox,
  transformAgain,
  transformEach,
  transformOf,
  transformOne,
} from '../src';
import { after, EMPTY } from './fixtures';

/** A shape on a layer of its own, at x, y with the size given. */
function shape(photo: PhotoDocument, x: number, y: number, size = 0.1) {
  return after(
    { ...photo, selection: { kind: 'output' } },
    addBoard(photo, {
      name: 'Shape',
      contents: [
        {
          toolId: 'layer:shape',
          values: {
            placement: { x, y, width: size, height: size, rotation: 0 },
          },
        },
      ],
      others: [],
    }),
  );
}

const boxes = (photo: PhotoDocument) =>
  photo.steps.flatMap((step) => {
    const placed = placedBox(step);
    return placed ? [placed.box] : [];
  });

const two = () => {
  let photo = shape(EMPTY, 0.1, 0.1);
  photo = shape(photo, 0.6, 0.5, 0.2);
  return { photo, ids: Object.keys(photo.groups) };
};

describe('transformOne', () => {
  const box = { x: 0.2, y: 0.2, width: 0.2, height: 0.1, rotation: 0 };

  it('scales about the middle, or about a corner', () => {
    const middle = transformOne(box, { scaleX: 200, scaleY: 50 });
    expect(middle.x).toBeCloseTo(0.1);
    expect(middle.width).toBeCloseTo(0.4);
    expect(middle.y + middle.height / 2).toBeCloseTo(0.25);
    const corner = transformOne(box, { scaleX: 200, origin: [0, 0] });
    expect(corner.x).toBeCloseTo(0.2);
    expect(corner.width).toBeCloseTo(0.4);
  });

  it('turns about a corner as a true turn on a wide frame', () => {
    const size = { width: 200, height: 100 };
    const turned = transformOne(box, { rotate: 90, origin: [0, 0] }, 1, size);
    expect(turned.rotation).toBe(90);
    // The middle swung a quarter turn round the top left corner, in pixels.
    const mx = (turned.x + turned.width / 2) * 200;
    const my = (turned.y + turned.height / 2) * 100;
    expect(mx).toBeCloseTo(40 - 5);
    expect(my).toBeCloseTo(20 + 20);
  });

  it('keeps a slanted box’s reference point where it was (RT-50)', () => {
    const size = { width: 200, height: 100 };
    const slanted = { ...box, rotation: 30, skewX: 35 };
    const pinned = (placed: typeof slanted) =>
      applyAffine(placementAffine(placed, size), 0, 1);
    for (const how of [
      { scaleX: 150, scaleY: 70, origin: [0, 1] as [number, number] },
      { rotate: 40, origin: [0, 1] as [number, number] },
    ]) {
      const moved = transformOne(slanted, how, 1, size);
      const [x, y] = pinned(moved);
      const [wx, wy] = pinned(slanted);
      expect(x).toBeCloseTo(wx, 1);
      expect(y).toBeCloseTo(wy, 1);
    }
  });

  it('mirrors across the reference point', () => {
    const flipped = transformOne(box, { flipX: true, origin: [0, 0.5] });
    expect(flipped.flipX).toBe(true);
    expect(flipped.x).toBeCloseTo(0);
  });
});

describe('transformEach', () => {
  it('changes each item about itself, as one edit', () => {
    const { photo, ids } = two();
    const each = after(
      photo,
      transformEach(photo, ids, { scaleX: 50, scaleY: 50, rotate: 10 }),
    );
    const [a, b] = boxes(each);
    expect(a.x + a.width / 2).toBeCloseTo(0.15);
    expect(b.x + b.width / 2).toBeCloseTo(0.7);
    expect([a.width, b.width]).toEqual([0.05, 0.1]);
    expect([a.rotation, b.rotation]).toEqual([10, 10]);
    expect(transformEach(photo, ids, {})).toBeNull();
  });

  it('varies at random, the same for the same seed', () => {
    const { photo, ids } = two();
    const how = { moveX: 0.2, random: true, seed: 3 };
    const once = boxes(after(photo, transformEach(photo, ids, how)));
    const again = boxes(after(photo, transformEach(photo, ids, how)));
    expect(once).toEqual(again);
    const moves = once.map((box, k) => box.x - boxes(photo)[k].x);
    for (const move of moves) {
      expect(move).toBeGreaterThanOrEqual(0);
      expect(move).toBeLessThanOrEqual(0.2);
    }
    expect(moves[0]).not.toBeCloseTo(moves[1]);
  });
});

describe('transformAgain', () => {
  it('moves them again by the last move', () => {
    const { photo, ids } = two();
    const recipe = { kind: 'together', by: [0.05, 0] } as const;
    const edit = transformAgain(photo, ids, recipe);
    expect(edit?.result).toEqual(ids);
    expect(boxes(after(photo, edit)).map((box) => box.x)).toEqual([
      0.15000000000000002, 0.65,
    ]);
  });

  it('repeats on a copy, leaving the original', () => {
    const { photo, ids } = two();
    const edit = transformAgain(photo, [ids[0]], {
      kind: 'each',
      how: { moveY: 0.2 },
      copy: true,
    });
    const next = after(photo, edit);
    expect(edit?.result).toHaveLength(1);
    expect(edit?.result[0]).not.toBe(ids[0]);
    const ys = boxes(next).map((box) => box.y);
    expect(ys).toHaveLength(3);
    expect(ys).toContain(0.1);
    expect(ys.some((y) => Math.abs(y - 0.3) < 1e-9)).toBe(true);
  });
});

describe('transformOf', () => {
  it('reads a move of one item as the same move again', () => {
    const { photo, ids } = two();
    const moved = after(photo, transformEach(photo, [ids[0]], { moveX: 0.1 }));
    const recipe = transformOf(photo, moved);
    if (!recipe) throw new Error('No transformation read.');
    expect(recipe.kind).toBe('each');
    const again = after(moved, transformAgain(moved, [ids[0]], recipe));
    expect(boxes(again)[0].x).toBeCloseTo(0.3);
  });

  it('reads Transform Each as each, a scale of the whole as together', () => {
    const { photo, ids } = two();
    const each = after(photo, transformEach(photo, ids, { scaleX: 50 }));
    expect(transformOf(photo, each)).toMatchObject({
      kind: 'each',
      how: { scaleX: 50 },
    });
    const both = after(
      photo,
      transformAgain(photo, ids, {
        kind: 'together',
        scaleX: 1.2,
        scaleY: 1.2,
      }),
    );
    const recipe = transformOf(photo, both);
    expect(recipe).toMatchObject({ kind: 'together' });
    if (recipe?.kind === 'together') expect(recipe.scaleX).toBeCloseTo(1.2);
  });

  it('is nothing for an edit that is not only a transformation', () => {
    const { photo } = two();
    const more = shape(photo, 0.3, 0.3);
    expect(transformOf(photo, more)).toBeNull();
    expect(transformOf(photo, photo)).toBeNull();
  });
});
