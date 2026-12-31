import { describe, expect, it } from 'vitest';

import {
  changeOnPath,
  lineAmong,
  objectsOnPathOf,
  type PhotoDocument,
  putOnPath,
  readDocument,
  releaseFromPath,
  savedDocument,
  settle,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 1000 };

type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};

/** Three small squares in a corner and a straight path across the middle. */
function scene() {
  let photo = EMPTY;
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) {
    const made = layered(photo, 'layer:shape', {
      values: {
        shape: 'rect',
        placement: { x: 0, y: 0, width: 0.1, height: 0.1, rotation: 10 * i },
      },
    });
    photo = made.photo;
    ids.push(made.id);
  }
  const path = layered(photo, 'layer:path', {
    values: {
      path: [
        {
          closed: false,
          points: [
            { x: 0, y: 0.5 },
            { x: 1, y: 0.5 },
          ],
        },
      ],
      placement: { x: 0.1, y: 0.45, width: 0.8, height: 0.1, rotation: 0 },
    },
  });
  return { photo: path.photo, ids, path: path.id };
}

const middleOf = (photo: PhotoDocument, id: string) => {
  const box = photo.steps.find((step) => step.id === id)?.values
    .placement as Box;
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    rotation: box.rotation,
  };
};

describe('objects on a path', () => {
  it('are spread evenly along it, end to end', () => {
    const { photo, ids, path } = scene();
    const edit = putOnPath(photo, { ids, path }, FRAME);
    if (!edit) throw new Error('nothing');
    const on = after(photo, edit);
    const middles = ids.map((id) => middleOf(on, id));
    expect(middles.map((m) => m.x)).toEqual(
      [0.1, 0.5, 0.9].map((x) => expect.closeTo(x, 4)),
    );
    for (const m of middles) expect(m.y).toBeCloseTo(0.5, 4);
    // Their own turns kept.
    expect(middles.map((m) => m.rotation)).toEqual([0, 10, 20]);
  });

  it('follow the path when it moves, and sit with an edge on it', () => {
    const { photo, ids, path } = scene();
    let on = after(photo, putOnPath(photo, { ids, path, align: 'top' }, FRAME));
    // The tops on the path: the middles half a square below.
    expect(middleOf(on, ids[0]).y).toBeCloseTo(0.55, 4);
    on = settle(on, {
      steps: on.steps.map((step) =>
        step.id === path
          ? {
              ...step,
              values: {
                ...step.values,
                placement: {
                  x: 0.1,
                  y: 0.15,
                  width: 0.8,
                  height: 0.1,
                  rotation: 0,
                },
              },
            }
          : step,
      ),
      selection: on.selection,
    });
    expect(middleOf(on, ids[1]).y).toBeCloseTo(0.25, 4);
    // Dragged off it, one goes back on.
    const dragged = settle(on, {
      steps: on.steps.map((step) =>
        step.id === ids[2]
          ? {
              ...step,
              values: {
                ...step.values,
                placement: {
                  x: 0.5,
                  y: 0.8,
                  width: 0.1,
                  height: 0.1,
                  rotation: 20,
                },
              },
            }
          : step,
      ),
      selection: on.selection,
    });
    expect(middleOf(dragged, ids[2])).toMatchObject({
      x: expect.closeTo(0.9, 4),
      y: expect.closeTo(0.25, 4),
    });
  });

  it('turn with the path, start further along, and are released', () => {
    const { photo, ids, path } = scene();
    let on = after(
      photo,
      putOnPath(photo, { ids: [ids[0]], path, start: 50 }, FRAME),
    );
    expect(middleOf(on, ids[0]).x).toBeCloseTo(0.5, 4);
    on = after(on, changeOnPath(on, path, { rotate: true, start: 0 }));
    expect(middleOf(on, ids[0]).x).toBeCloseTo(0.1, 4);
    expect(objectsOnPathOf(on, ids[0])?.rotate).toBe(true);
    // Kept in a saved document.
    expect(readDocument(savedDocument(on)).layout?.onPath).toEqual(
      on.layout?.onPath,
    );
    const free = after(on, releaseFromPath(on, ids[0]));
    expect(free.layout?.onPath).toBeUndefined();
    // Released: the path moves without it.
    const moved = settle(free, {
      steps: free.steps.map((step) =>
        step.id === path
          ? {
              ...step,
              values: {
                ...step.values,
                placement: {
                  x: 0.1,
                  y: 0.8,
                  width: 0.8,
                  height: 0.1,
                  rotation: 0,
                },
              },
            }
          : step,
      ),
      selection: free.selection,
    });
    expect(middleOf(moved, ids[0]).y).toBeCloseTo(0.5, 4);
  });

  it('forget a thing or path deleted, and refuse what has no box or no path', () => {
    const { photo, ids, path } = scene();
    const on = after(photo, putOnPath(photo, { ids, path }, FRAME));
    const gone = settle(on, {
      steps: on.steps.filter((step) => step.id !== path),
      selection: on.selection,
    });
    expect(gone.layout?.onPath).toBeUndefined();
    expect(putOnPath(photo, { ids, path: ids[0] }, FRAME)?.result).toEqual(
      ids.slice(1),
    );
    expect(putOnPath(photo, { ids: [path], path }, FRAME)).toBeNull();
    expect(putOnPath(photo, { ids, path: 'none' }, FRAME)).toBeNull();
  });
});

describe('lineAmong', () => {
  it('is the longest path of what is picked, or the longest edge of a shape', () => {
    const { photo, ids, path } = scene();
    expect(lineAmong(photo, [...ids, path], FRAME)).toBe(path);
    expect(lineAmong(photo, ids, FRAME)).toBe(ids[0]);
    expect(lineAmong(photo, ['gone'], FRAME)).toBeNull();
  });
});
