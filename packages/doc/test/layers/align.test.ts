import { describe, expect, it } from 'vitest';

import { addBoard, alignSteps, type PhotoDocument, placedBox } from '../../src';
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

const boxes = (photo: PhotoDocument) =>
  photo.steps.flatMap((step) => {
    const placed = placedBox(step);
    return placed ? [placed.box] : [];
  });

describe('alignSteps', () => {
  it('lines one item up to the canvas', () => {
    const photo = shape(EMPTY, 0.3, 0.4);
    const id = photo.steps.at(-1)?.id ?? '';
    const right = after(photo, alignSteps(photo, [id], 'right'));
    expect(boxes(right)[0]).toMatchObject({ x: 0.9, y: 0.4 });
    const middle = after(right, alignSteps(right, [id], 'middle'));
    expect(boxes(middle)[0]?.y).toBeCloseTo(0.45);
    // Already there: nothing to do.
    expect(alignSteps(middle, [id], 'middle')).toBeNull();
  });

  it('lines up to a key object not named among them', () => {
    let photo = shape(EMPTY, 0.1, 0.1);
    photo = shape(photo, 0.5, 0.3, 0.2);
    const [key, other] = Object.keys(photo.groups);
    const left = after(photo, alignSteps(photo, [other], 'left', { to: key }));
    expect(boxes(left).map((box) => box.x)).toEqual([0.1, 0.1]);
  });

  it('lines up what is drawn, not the box it is drawn in', () => {
    // A square picture drawn whole in a wide box: it shows in the box's middle.
    const photo = after(
      { ...EMPTY, selection: { kind: 'output' } },
      addBoard(EMPTY, {
        name: 'Image',
        contents: [
          {
            toolId: 'layer:image',
            values: {
              photos: ['square'],
              fit: 'contain',
              placement: {
                x: 0.1,
                y: 0.2,
                width: 0.8,
                height: 0.4,
                rotation: 0,
              },
            },
          },
        ],
        others: [],
      }),
    );
    const id = photo.steps.at(-1)?.id ?? '';
    const frame = { width: 1000, height: 500 };
    const left = after(
      photo,
      alignSteps(photo, [id], 'left', {
        to: 'canvas',
        frame,
        pictureAspect: () => 1,
      }),
    );
    // The picture is 200 px of the 800 px box: 300 px each side of it.
    expect(boxes(left)[0]?.x).toBeCloseTo(-0.3, 9);
  });

  it('lines several up to the box around them, by their ids or their layers', () => {
    let photo = shape(EMPTY, 0.1, 0.1);
    photo = shape(photo, 0.5, 0.3, 0.2);
    const groups = Object.keys(photo.groups);
    const left = after(photo, alignSteps(photo, groups, 'left'));
    expect(boxes(left).map((box) => box.x)).toEqual([0.1, 0.1]);
    const bottom = after(left, alignSteps(left, groups, 'bottom'));
    expect(boxes(bottom).map((box) => box.y + box.height)).toEqual([0.5, 0.5]);
  });

  it('spaces three or more evenly between the outermost', () => {
    let photo = shape(EMPTY, 0, 0.1);
    photo = shape(photo, 0.2, 0.1);
    photo = shape(photo, 0.9, 0.1);
    const ids = Object.keys(photo.groups);
    expect(
      alignSteps(photo, ids.slice(0, 2), 'distribute-horizontal'),
    ).toBeNull();
    const spread = after(
      photo,
      alignSteps(photo, ids, 'distribute-horizontal'),
    );
    const xs = boxes(spread).map((box) => box.x);
    expect(xs[0]).toBeCloseTo(0);
    expect(xs[1]).toBeCloseTo(0.45);
    expect(xs[2]).toBeCloseTo(0.9);
  });

  it('leaves text in a fixed spot alone', () => {
    const photo = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Text',
        contents: [{ toolId: 'layer:text', values: { position: 'bottom' } }],
        others: [],
      }),
    );
    expect(alignSteps(photo, Object.keys(photo.groups), 'left')).toBeNull();
  });
});

describe('alignSteps to a key object, the canvas, by edges and spacing', () => {
  const three = () => {
    let photo = shape(EMPTY, 0.1, 0.1, 0.1);
    photo = shape(photo, 0.4, 0.3, 0.2);
    photo = shape(photo, 0.7, 0.6, 0.1);
    return { photo, ids: Object.keys(photo.groups) };
  };

  it('lines up to a key object, which stays put', () => {
    const { photo, ids } = three();
    const moved = after(photo, alignSteps(photo, ids, 'top', { to: ids[1] }));
    expect(boxes(moved).map((box) => box.y)).toEqual([0.3, 0.3, 0.3]);
    expect(boxes(moved)[1]).toEqual(boxes(photo)[1]);
  });

  it('lines several up to the canvas', () => {
    const { photo, ids } = three();
    const right = after(
      photo,
      alignSteps(photo, ids, 'right', { to: 'canvas' }),
    );
    expect(boxes(right).map((box) => box.x + box.width)).toEqual([1, 1, 1]);
  });

  it('spaces them exactly as far apart as asked, out from the key', () => {
    const { photo, ids } = three();
    const spaced = after(
      photo,
      alignSteps(photo, ids, 'distribute-horizontal', {
        to: ids[1],
        spacing: 0.05,
      }),
    );
    const [a, b, c] = boxes(spaced);
    expect(b.x).toBe(0.4);
    expect(a.x + a.width).toBeCloseTo(0.35);
    expect(c.x).toBeCloseTo(0.65);
    // Two are enough for spacing.
    expect(
      alignSteps(photo, ids.slice(0, 2), 'distribute-horizontal', {
        spacing: 0.1,
      }),
    ).not.toBeNull();
  });

  it('distributes by an edge: centers evenly apart', () => {
    const { photo, ids } = three();
    const even = after(photo, alignSteps(photo, ids, 'distribute-centers'));
    const centers = boxes(even).map((box) => box.x + box.width / 2);
    expect(centers[0]).toBeCloseTo(0.15);
    expect(centers[1]).toBeCloseTo(0.45);
    expect(centers[2]).toBeCloseTo(0.75);
    const lefts = after(photo, alignSteps(photo, ids, 'distribute-bottom'));
    const bottoms = boxes(lefts).map((box) => box.y + box.height);
    expect(bottoms[1] - bottoms[0]).toBeCloseTo(bottoms[2] - bottoms[1]);
  });
});
