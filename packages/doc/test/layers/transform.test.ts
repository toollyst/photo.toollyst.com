import { type Placement, placementOutline } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  type PhotoDocument,
  placedBounds,
  placedBox,
  toggleLock,
  transformBox,
  transformSteps,
  turnedBounds,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/** A shape on a layer of its own, at x, y with the size given. */
function shape(
  photo: PhotoDocument,
  x: number,
  y: number,
  size = 0.1,
  rotation = 0,
) {
  return after(
    { ...photo, selection: { kind: 'output' } },
    addBoard(photo, {
      name: 'Shape',
      contents: [
        {
          toolId: 'layer:shape',
          values: { placement: { x, y, width: size, height: size, rotation } },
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

const shapeIds = (photo: PhotoDocument) =>
  photo.steps.filter((step) => placedBox(step)).map((step) => step.id);

describe('placedBounds', () => {
  it('is the box around the items, by step or by layer', () => {
    let photo = shape(EMPTY, 0.1, 0.2);
    photo = shape(photo, 0.5, 0.6, 0.2);
    const bounds = placedBounds(photo, shapeIds(photo));
    expect(bounds?.x).toBeCloseTo(0.1);
    expect(bounds?.y).toBeCloseTo(0.2);
    expect(bounds?.width).toBeCloseTo(0.6);
    expect(bounds?.height).toBeCloseTo(0.6);
    expect(placedBounds(photo, Object.keys(photo.groups))).toEqual(bounds);
    expect(placedBounds(photo, ['nothing'])).toBeNull();
  });

  it('holds a turned box whole', () => {
    const bounds = turnedBounds({
      x: 0.4,
      y: 0.4,
      width: 0.2,
      height: 0.2,
      rotation: 45,
    });
    expect(bounds.width).toBeCloseTo(0.2 * Math.SQRT2);
    expect(bounds.x + bounds.width / 2).toBeCloseTo(0.5);
  });
});

describe('transformSteps', () => {
  it('moves every item by the same offset, as one undo entry', () => {
    let photo = shape(EMPTY, 0.1, 0.1);
    photo = shape(photo, 0.5, 0.3);
    const ids = shapeIds(photo);
    const edit = transformSteps(photo, ids, {
      from: { x: 0, y: 0, width: 1, height: 1 },
      to: { x: 0.1, y: -0.05, width: 1, height: 1 },
    });
    expect(edit).toMatchObject({ label: 'Move items', live: true });
    expect(edit?.key).toBe(`transform:${ids.join(',')}`);
    const moved = boxes(after(photo, edit));
    expect(moved[0]?.x).toBeCloseTo(0.2);
    expect(moved[0]?.y).toBeCloseTo(0.05);
    expect(moved[1]?.x).toBeCloseTo(0.6);
    expect(moved[1]?.y).toBeCloseTo(0.25);
  });

  it('scales positions and sizes about the box around them', () => {
    let photo = shape(EMPTY, 0.1, 0.1);
    photo = shape(photo, 0.3, 0.3);
    const ids = shapeIds(photo);
    const from = placedBounds(photo, ids);
    if (!from) throw new Error('no bounds');
    // Twice as big, the top left corner staying put.
    const to = { ...from, width: from.width * 2, height: from.height * 2 };
    const edit = transformSteps(photo, ids, { from, to });
    expect(edit?.label).toBe('Scale items');
    const [a, b] = boxes(after(photo, edit));
    expect(a).toMatchObject({ rotation: 0 });
    expect(a?.x).toBeCloseTo(0.1);
    expect(a?.width).toBeCloseTo(0.2);
    expect(b?.x).toBeCloseTo(0.5);
    expect(b?.y).toBeCloseTo(0.5);
    expect(b?.width).toBeCloseTo(0.2);
    expect(placedBounds(after(photo, edit), ids)?.width).toBeCloseTo(0.6);
  });

  it('turns the items about the middle of the box', () => {
    let photo = shape(EMPTY, 0.1, 0.45);
    photo = shape(photo, 0.8, 0.45);
    const ids = shapeIds(photo);
    const from = placedBounds(photo, ids);
    if (!from) throw new Error('no bounds');
    const edit = transformSteps(photo, ids, { from, to: from, rotation: 90 });
    expect(edit?.label).toBe('Rotate items');
    const [a, b] = boxes(after(photo, edit));
    // Side by side becomes one above the other, each turned a quarter.
    expect(a?.x).toBeCloseTo(0.45);
    expect(a?.y).toBeCloseTo(0.1);
    expect(b?.y).toBeCloseTo(0.8);
    expect(a?.rotation).toBe(90);
  });

  it('turns true on a frame that is not square', () => {
    const box = { x: 0.7, y: 0.45, width: 0.1, height: 0.1, rotation: 0 };
    const frame = { x: 0, y: 0, width: 1, height: 1 };
    const turned = transformBox(box, {
      from: frame,
      to: frame,
      rotation: 90,
      size: { width: 200, height: 100 },
    });
    // 50 px right of the middle becomes 50 px below it: 0.5 of a 100 px height.
    expect(turned.x + turned.width / 2).toBeCloseTo(0.5);
    expect(turned.y + turned.height / 2).toBeCloseTo(1);
  });

  it('moves what is on a layer when the layer is named', () => {
    let photo = shape(EMPTY, 0.1, 0.1);
    photo = shape(photo, 0.6, 0.6);
    const [first] = Object.keys(photo.groups);
    const edit = transformSteps(photo, [first ?? ''], {
      from: { x: 0, y: 0, width: 1, height: 1 },
      to: { x: 0.2, y: 0, width: 1, height: 1 },
    });
    const [a, b] = boxes(after(photo, edit));
    const xs = [a?.x ?? 0, b?.x ?? 0].sort();
    expect(xs[0]).toBeCloseTo(0.3);
    expect(xs[1]).toBeCloseTo(0.6);
  });

  it('is null when nothing would move', () => {
    const photo = shape(EMPTY, 0.1, 0.1);
    const frame = { x: 0, y: 0, width: 1, height: 1 };
    expect(
      transformSteps(photo, shapeIds(photo), { from: frame, to: frame }),
    ).toBeNull();
    expect(transformSteps(photo, [], { from: frame, to: frame })).toBeNull();
  });
});

/** A polygon's area. */
const area = (points: [number, number][]) =>
  Math.abs(
    points.reduce((sum, [x, y], i) => {
      const [nx, ny] = points[(i + 1) % points.length];
      return sum + x * ny - nx * y;
    }, 0),
  ) / 2;

describe('transformBox, a turned box scaled one way (RT-108)', () => {
  const size = { width: 300, height: 200 };
  const square = (rotation: number, more: Partial<Placement> = {}) => ({
    x: 0.4,
    y: 0.35,
    width: 0.1,
    height: 0.15,
    rotation,
    ...more,
  });

  for (const box of [
    square(45),
    square(30, { skewX: 20 }),
    square(-70, { flipX: true }),
  ]) {
    it(`lands where the group's map takes it: ${JSON.stringify(box)}`, () => {
      const from = turnedBounds(box, size);
      const to = { ...from, width: from.width * 2 };
      const moved = transformBox(box, { from, to, size });
      // Each corner where the group's scale takes it, in pixels.
      const want = placementOutline(box, size).map(([x, y]) => [
        (to.x + (x / size.width - from.x) * 2) * size.width,
        y,
      ]);
      placementOutline(moved, size).forEach(([x, y], i) => {
        expect(x).toBeCloseTo(want[i][0], 0);
        expect(y).toBeCloseTo(want[i][1], 0);
      });
      // Twice as wide one way: twice the area, the sheared box Illustrator
      // makes, not a turned box grown both ways (1.58 × 1.58 at 45°).
      expect(
        area(placementOutline(moved, size)) / area(placementOutline(box, size)),
      ).toBeCloseTo(2, 2);
    });
  }
});

describe('a locked layer', () => {
  const two = shape(shape(EMPTY, 0.1, 0.1), 0.5, 0.5);
  const [first, second] = shapeIds(two);
  const move = {
    from: { x: 0, y: 0, width: 1, height: 1 },
    to: { x: 0.1, y: 0, width: 1, height: 1 },
  };

  it('stays put while the others move, as on the canvas', () => {
    if (!first || !second) throw new Error('no shapes');
    const locked = after(two, toggleLock(two, { stepId: first }));
    const moved = after(locked, transformSteps(locked, [first, second], move));
    expect(boxes(moved)[0]).toEqual(boxes(two)[0]);
    expect(boxes(moved)[1]?.x).toBeCloseTo(0.6);
  });

  it('stays put in a locked layer, and alone nothing moves', () => {
    const group = two.steps.find((s) => s.id === first)?.groupId;
    if (!first || !group) throw new Error('no layer');
    const locked = after(two, toggleLock(two, { groupId: group }));
    expect(transformSteps(locked, [first], move)).toBeNull();
    expect(transformSteps(locked, [group], move)).toBeNull();
  });
});
