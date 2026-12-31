import { type Placement, placementBounds, type Size } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type Alignment,
  addBoard,
  alignSteps,
  arrangeSteps,
  ownStepOf,
  type PhotoDocument,
  placedBox,
  placeNumbers,
  readingOrder,
  setPlaceNumbers,
  spacingOf,
  thingsOf,
  transformEach,
  transformSteps,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME: Size = { width: 1200, height: 800 };

/** A layer with a shape for each box. */
function layer(
  photo: PhotoDocument,
  boxes: Placement[],
  values?: Record<string, unknown>,
) {
  return after(
    { ...photo, selection: { kind: 'output' } },
    addBoard(photo, {
      name: 'Shape',
      values,
      contents: boxes.map((placement) => ({
        toolId: 'layer:shape',
        values: { placement },
      })),
      others: [],
    }),
  );
}

const TURNED: Placement = {
  x: 0.1,
  y: 0.2,
  width: 0.2,
  height: 0.1,
  rotation: 30,
};
const SLANTED: Placement = {
  x: 0.45,
  y: 0.5,
  width: 0.15,
  height: 0.2,
  rotation: -12,
  skewX: 25,
};
const PLAIN: Placement = {
  x: 0.75,
  y: 0.1,
  width: 0.1,
  height: 0.3,
  rotation: 0,
};

const three = () => {
  let photo = layer(EMPTY, [TURNED]);
  photo = layer(photo, [SLANTED]);
  photo = layer(photo, [PLAIN]);
  return { photo, ids: Object.keys(photo.groups) };
};

/** What shows of each thing, in pixels. */
const shown = (photo: PhotoDocument, ids: string[]) =>
  thingsOf(photo, ids, { frame: FRAME }).map(({ box }) => ({
    left: box.x * FRAME.width,
    right: (box.x + box.width) * FRAME.width,
    top: box.y * FRAME.height,
    bottom: (box.y + box.height) * FRAME.height,
  }));

const inBox = (photo: PhotoDocument, groupId: string) =>
  photo.steps
    .filter((step) => step.groupId === groupId)
    .flatMap((step) => placedBox(step)?.box ?? []);

describe('lining up what shows', () => {
  it('goes by the upright box round a turned or slanted one, every way', () => {
    const { photo, ids } = three();
    const read: Partial<
      Record<
        Alignment,
        (box: {
          left: number;
          right: number;
          top: number;
          bottom: number;
        }) => number
      >
    > = {
      left: (box) => box.left,
      right: (box) => box.right,
      center: (box) => (box.left + box.right) / 2,
      top: (box) => box.top,
      bottom: (box) => box.bottom,
      middle: (box) => (box.top + box.bottom) / 2,
    };
    for (const [how, at] of Object.entries(read)) {
      const made = after(
        photo,
        alignSteps(photo, ids, how as Alignment, { frame: FRAME }),
      );
      const [a, b, c] = shown(made, ids).map(at);
      expect(b).toBeCloseTo(a, 2);
      expect(c).toBeCloseTo(a, 2);
      // To the canvas's own edge or middle.
      const canvas = after(
        photo,
        alignSteps(photo, ids, how as Alignment, {
          frame: FRAME,
          to: 'canvas',
        }),
      );
      const whole = { left: 0, right: 1200, top: 0, bottom: 800 };
      for (const each of shown(canvas, ids)) {
        expect(at(each)).toBeCloseTo(at(whole), 2);
      }
    }
  });

  it('spaces them by what shows, evenly or exactly, and says the space', () => {
    const { photo, ids } = three();
    expect(spacingOf(photo, ids, 'x', FRAME)).toBeNull();
    const even = after(
      photo,
      alignSteps(photo, ids, 'distribute-horizontal', { frame: FRAME }),
    );
    const [a, b, c] = shown(even, ids);
    expect(c.left - b.right).toBeCloseTo(b.left - a.right, 2);
    expect(spacingOf(even, ids, 'x', FRAME)).toBeCloseTo(b.left - a.right, 2);
    const exact = after(
      photo,
      alignSteps(photo, ids, 'distribute-horizontal', {
        frame: FRAME,
        spacing: 20 / 1200,
      }),
    );
    expect(spacingOf(exact, ids, 'x', FRAME)).toBeCloseTo(20, 2);
    // The first stays.
    expect(shown(exact, ids)[0].left).toBeCloseTo(shown(photo, ids)[0].left, 6);
  });

  it('spreads two from edge to edge of the canvas', () => {
    const { photo, ids } = three();
    const [a, b] = ids;
    const wide = after(
      photo,
      alignSteps(photo, [a, b], 'distribute-horizontal', {
        frame: FRAME,
        to: 'canvas',
      }),
    );
    const [left, right] = shown(wide, [a, b]);
    expect(left.left).toBeCloseTo(0, 2);
    expect(right.right).toBeCloseTo(1200, 2);
  });

  it('keeps a layer of several as it is laid out, moved as one thing', () => {
    let photo = layer(EMPTY, [
      { x: 0.2, y: 0.2, width: 0.1, height: 0.1, rotation: 0 },
      { x: 0.4, y: 0.3, width: 0.1, height: 0.1, rotation: 0 },
    ]);
    photo = layer(photo, [PLAIN]);
    const [two, plain] = Object.keys(photo.groups);
    const made = after(
      photo,
      alignSteps(photo, [two, plain], 'right', { frame: FRAME }),
    );
    const [a, b] = inBox(made, two);
    expect(b.x - a.x).toBeCloseTo(0.2, 9);
    expect(b.x + b.width).toBeCloseTo(0.85, 9);
    // Turned each about its own middle, it turns as one.
    const turned = after(
      photo,
      transformEach(photo, [two], { rotate: 90 }, FRAME),
    );
    const [c, d] = inBox(turned, two);
    expect([c.rotation, d.rotation]).toEqual([90, 90]);
    const middle = (box: Placement) => [
      (box.x + box.width / 2) * 1200,
      (box.y + box.height / 2) * 800,
    ];
    const [[ax, ay], [bx, by]] = [middle(c), middle(d)];
    // 240 px across and 80 down becomes 80 the other way and 240 down.
    expect(bx - ax).toBeCloseTo(-80, 3);
    expect(by - ay).toBeCloseTo(240, 3);
    // Mirrored, they change places.
    const mirrored = after(
      photo,
      transformEach(photo, [two], { flipX: true }, FRAME),
    );
    const [e, f] = inBox(mirrored, two);
    expect(e.x).toBeCloseTo(0.4, 6);
    expect(f.x).toBeCloseTo(0.2, 6);
    expect(e.flipX).toBe(true);
  });

  it('moves a smart object by the box it shows in, what is on it staying', () => {
    let photo = layer(
      EMPTY,
      [{ x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 }],
      {
        placement: { x: 0.1, y: 0.1, width: 0.3, height: 0.3, rotation: 45 },
        source: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
      },
    );
    const [smart] = Object.keys(photo.groups);
    photo = layer(photo, [PLAIN]);
    const made = after(
      photo,
      alignSteps(photo, [smart], 'left', { frame: FRAME }),
    );
    expect(inBox(made, smart)).toEqual(inBox(photo, smart));
    const own = ownStepOf(made, smart)?.values.placement as Placement;
    expect(placementBounds(own, FRAME).x).toBeCloseTo(0, 6);
    const moved = after(
      photo,
      transformSteps(photo, [smart], {
        from: { x: 0, y: 0, width: 1, height: 1 },
        to: { x: 0.1, y: 0, width: 1, height: 1 },
        size: FRAME,
      }),
    );
    expect(inBox(moved, smart)).toEqual(inBox(photo, smart));
    expect(ownStepOf(moved, smart)?.values.placement).toMatchObject({
      x: expect.closeTo(0.2, 9),
    });
  });

  it('lines up to the artboard they are on, or one by its name', () => {
    const shapes = three().photo;
    const boards = [
      { name: 'One', x: 0, y: 0, width: 500, height: 800 },
      { name: 'Two', x: 600, y: 0, width: 600, height: 800 },
    ];
    const photo: PhotoDocument = {
      ...shapes,
      steps: [
        ...shapes.steps,
        {
          id: 'pages',
          toolId: 'layer:artboards',
          enabled: true,
          values: { boards },
          overrides: {},
        },
      ],
    };
    const plain = Object.keys(photo.groups)[2];
    const left = after(
      photo,
      alignSteps(photo, [plain], 'left', { frame: FRAME, to: 'artboard' }),
    );
    expect(shown(left, [plain])[0].left).toBeCloseTo(600, 2);
    const other = after(
      photo,
      alignSteps(photo, [plain], 'right', { frame: FRAME, to: 'One' }),
    );
    expect(shown(other, [plain])[0].right).toBeCloseTo(500, 2);
  });

  it('lays a thousand out at once, quickly', () => {
    let photo = layer(EMPTY, [TURNED]);
    const [first] = photo.steps;
    const steps = [];
    const groups: PhotoDocument['groups'] = {};
    for (let k = 0; k < 1000; k++) {
      groups[`g${k}`] = { ...Object.values(photo.groups)[0], id: `g${k}` };
      for (const step of photo.steps) {
        steps.push({ ...step, id: `${step.id}-${k}`, groupId: `g${k}` });
      }
    }
    expect(first).toBeDefined();
    photo = { ...photo, steps, groups };
    const ids = Object.keys(groups);
    const started = performance.now();
    const made = after(
      photo,
      arrangeSteps(photo, ids, { kind: 'grid' }, { size: FRAME }),
    );
    alignSteps(made, ids, 'left', { frame: FRAME });
    expect(performance.now() - started).toBeLessThan(1500);
    const bounds = shown(made, ids.slice(0, 2));
    expect(bounds[1].left).toBeGreaterThan(bounds[0].right);
  });
});

describe('where things are, in numbers', () => {
  const options = { frame: FRAME };

  it('says and sets the place by what shows, the sides by its own', () => {
    const { photo, ids } = three();
    const [turned] = ids;
    const corner = { ...options, point: [0, 0] as const };
    const now = placeNumbers(photo, [turned], corner);
    expect(now?.width).toBeCloseTo(240, 6);
    expect(now?.height).toBeCloseTo(80, 6);
    expect(now?.rotation).toBe(30);
    expect(now?.x).toBeCloseTo(shown(photo, [turned])[0].left, 6);
    const flush = after(
      photo,
      setPlaceNumbers(photo, [turned], { x: 0 }, corner),
    );
    expect(shown(flush, [turned])[0].left).toBeCloseTo(0, 6);
    const wide = after(
      photo,
      setPlaceNumbers(photo, [turned], { width: 480 }, options),
    );
    const [box] = inBox(wide, turned);
    expect(box.width).toBeCloseTo(0.4, 9);
    expect(box.height).toBeCloseTo(0.1, 9);
    expect(box.skewX ?? 0).toBeCloseTo(0, 6);
    const kept = after(
      photo,
      setPlaceNumbers(
        photo,
        [turned],
        { width: 480 },
        { ...options, keep: true },
      ),
    );
    expect(inBox(kept, turned)[0].height).toBeCloseTo(0.2, 9);
    const upright = after(
      photo,
      setPlaceNumbers(photo, [turned], { rotation: 0 }, options),
    );
    expect(inBox(upright, turned)[0].rotation).toBeCloseTo(0, 9);
  });

  it('sizes, moves and turns several as one, about the point asked', () => {
    const { photo, ids } = three();
    const corner = { ...options, point: [0, 0] as const };
    const now = placeNumbers(photo, ids, corner);
    if (!now) throw new Error('nothing placed');
    const half = after(
      photo,
      setPlaceNumbers(
        photo,
        ids,
        { width: now.width / 2 },
        { ...corner, keep: true },
      ),
    );
    const next = placeNumbers(half, ids, corner);
    expect(next?.x).toBeCloseTo(now.x, 3);
    expect(next?.y).toBeCloseTo(now.y, 3);
    expect(next?.width).toBeCloseTo(now.width / 2, 3);
    expect(next?.height).toBeCloseTo(now.height / 2, 3);
    const moved = after(photo, setPlaceNumbers(photo, ids, { y: 12 }, corner));
    expect(placeNumbers(moved, ids, corner)?.y).toBeCloseTo(12, 6);
    expect(setPlaceNumbers(photo, ids, { y: now.y }, corner)).toBeNull();
    const quarter = after(
      photo,
      setPlaceNumbers(photo, ids, { rotation: 90 }, options),
    );
    expect(placeNumbers(quarter, ids, options)?.width).toBeCloseTo(
      now.height,
      3,
    );
  });
});

describe('arranged where they are', () => {
  it('reads those with their tops in line as one row, however tall', () => {
    let photo = EMPTY;
    for (const [x, height] of [
      [0.1, 0.4],
      [0.4, 0.05],
      [0.7, 0.2],
    ]) {
      photo = layer(photo, [{ x, y: 0.2, width: 0.1, height, rotation: 0 }]);
    }
    const ids = Object.keys(photo.groups);
    expect(readingOrder(photo, [...ids].reverse(), { size: FRAME })).toEqual(
      ids,
    );
  });

  it('takes the room they need, none shrunk, in the order they are read', () => {
    const { photo, ids } = three();
    const order = readingOrder(photo, [...ids].reverse(), { size: FRAME });
    // The turned one, then the plain one beside it, then the one below.
    expect(order).toEqual([ids[0], ids[2], ids[1]]);
    for (const how of [
      { kind: 'grid', columns: 2 },
      { kind: 'row' },
      { kind: 'column' },
      { kind: 'circle' },
    ] as const) {
      const made = after(
        photo,
        arrangeSteps(photo, order, how, {
          within: 'here',
          gap: 0.05,
          size: FRAME,
        }),
      );
      const sides = (of: PhotoDocument) =>
        ids.map((id) => inBox(of, id).map(({ width }) => width.toFixed(9)));
      expect(sides(made)).toEqual(sides(photo));
      const boxes = shown(made, ids);
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const apart =
            a.right <= b.left + 0.01 ||
            b.right <= a.left + 0.01 ||
            a.bottom <= b.top + 0.01 ||
            b.bottom <= a.top + 0.01;
          expect(apart).toBe(true);
        }
      }
    }
  });
});
