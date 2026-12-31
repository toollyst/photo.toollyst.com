import { describe, expect, it } from 'vitest';

import {
  addBoard,
  arrangeSteps,
  type PhotoDocument,
  placedBounds,
  placedBox,
} from '../../src';
import { after, EMPTY } from '../fixtures';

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

/** Some shapes at the top left, and their layers' ids. */
function shapes(count: number, size = 0.1) {
  let photo = EMPTY;
  for (let i = 0; i < count; i++) photo = shape(photo, 0, 0, size);
  return { photo, ids: Object.keys(photo.groups) };
}

const boxes = (photo: PhotoDocument) =>
  photo.steps.flatMap((step) => {
    const placed = placedBox(step);
    return placed ? [placed.box] : [];
  });

describe('arrangeSteps', () => {
  it('lays a grid out, each centered in its cell, as square as it goes', () => {
    const { photo, ids } = shapes(4);
    const made = arrangeSteps(photo, ids, { kind: 'grid' }, { gap: 0 });
    expect(made?.label).toBe('Arrange in a grid');
    const laid = boxes(after(photo, made));
    // Two columns of 0.5: the centers at 0.25 and 0.75.
    expect(laid.map((box) => box.x + box.width / 2)).toEqual([
      0.25, 0.75, 0.25, 0.75,
    ]);
    expect(laid.map((box) => box.y + box.height / 2)).toEqual([
      0.25, 0.25, 0.75, 0.75,
    ]);
    // Their size stays when it fits.
    expect(laid.every((box) => Math.abs(box.width - 0.1) < 1e-9)).toBe(true);
  });

  it('shrinks what does not fit its cell, keeping its shape', () => {
    const { photo, ids } = shapes(3, 0.5);
    const laid = boxes(
      after(photo, arrangeSteps(photo, ids, { kind: 'grid', columns: 3 })),
    );
    for (const box of laid) {
      expect(box.width).toBeLessThan(1 / 3);
      expect(box.width).toBeCloseTo(box.height);
    }
  });

  it('puts a row side by side with the gap, centered, in the order given', () => {
    const { photo, ids } = shapes(3);
    const laid = boxes(
      after(
        photo,
        arrangeSteps(photo, [...ids].reverse(), { kind: 'row' }, { gap: 0.05 }),
      ),
    );
    // The last layer given first goes leftmost.
    const xs = laid.map((box) => box.x);
    expect(xs[2]).toBeCloseTo(0.5 - 0.2);
    expect(xs[1]).toBeCloseTo(0.5 - 0.05);
    expect(xs[0]).toBeCloseTo(0.5 + 0.1);
    expect(laid.every((box) => Math.abs(box.y - 0.45) < 1e-9)).toBe(true);
    const top = boxes(
      after(
        photo,
        arrangeSteps(
          photo,
          ids,
          { kind: 'column', align: 'start' },
          {
            within: { x: 0.6, y: 0, width: 0.4, height: 1 },
          },
        ),
      ),
    );
    expect(top.every((box) => Math.abs(box.x - 0.6) < 1e-9)).toBe(true);
  });

  it('spaces items round a circle, round on a frame that is not square', () => {
    const { photo, ids } = shapes(4);
    const size = { width: 2000, height: 1000 };
    const laid = boxes(
      after(
        photo,
        arrangeSteps(photo, ids, { kind: 'circle', radius: 0.4 }, { size }),
      ),
    );
    const centers = laid.map((box) => ({
      x: (box.x + box.width / 2) * size.width,
      y: (box.y + box.height / 2) * size.height,
    }));
    // The first at the top, then clockwise; 400 px from the middle.
    expect(centers[0].x).toBeCloseTo(1000);
    expect(centers[0].y).toBeCloseTo(100);
    expect(centers[1].x).toBeCloseTo(1400);
    expect(centers[1].y).toBeCloseTo(500);
    const turned = boxes(
      after(
        photo,
        arrangeSteps(photo, ids, { kind: 'circle', turn: true }, { size }),
      ),
    );
    // Kept within ±180°.
    expect(turned.map((box) => box.rotation)).toEqual([0, 90, -180, -90]);
  });

  it('centers several as they sit together, and does nothing twice', () => {
    let photo = shape(EMPTY, 0, 0);
    photo = shape(photo, 0.2, 0.1);
    const ids = Object.keys(photo.groups);
    const centered = after(photo, arrangeSteps(photo, ids, { kind: 'center' }));
    const around = placedBounds(centered, ids);
    expect(around?.x).toBeCloseTo(0.35);
    expect(around?.y).toBeCloseTo(0.4);
    expect(arrangeSteps(centered, ids, { kind: 'center' })).toBeNull();
    expect(arrangeSteps(EMPTY, ['nothing'], { kind: 'grid' })).toBeNull();
  });
});
