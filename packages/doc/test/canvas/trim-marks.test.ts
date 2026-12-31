import { describe, expect, it } from 'vitest';

import { createTrimMarks, type PhotoDocument, pathStepOf } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

const square = (photo: PhotoDocument) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      // 200–400 px across, 100–300 down.
      placement: { x: 0.2, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    },
  });

/** A path layer's subpaths as pixel points on the picture. */
function lines(photo: PhotoDocument, id: string) {
  const found = pathStepOf(photo, id);
  if (!found) throw new Error('not a path');
  const { x, y, width, height } = found.placement;
  return found.path.map((subpath) =>
    subpath.points.map((p) => [
      Math.round((x + p.x * width) * FRAME.width * 10) / 10,
      Math.round((y + p.y * height) * FRAME.height * 10) / 10,
    ]),
  );
}

describe('Create Trim Marks', () => {
  it('draws two marks outside each corner of the art, as a path on top', () => {
    const one = square(EMPTY);
    const edit = createTrimMarks(one.photo, FRAME, [one.id], {
      length: 24,
      offset: 8,
    });
    const done = after(one.photo, edit);
    const id = edit?.result ?? '';
    expect(done.steps.at(-1)?.id).toBe(id);
    expect(done.steps.find((step) => step.id === id)?.values.stroke).toBe(
      '#000000',
    );
    const marks = lines(done, id);
    expect(marks).toHaveLength(8);
    // The top left corner's: left of it and above it, apart from it.
    expect(marks[0]).toEqual([
      [192, 100],
      [168, 100],
    ]);
    expect(marks[1]).toEqual([
      [200, 92],
      [200, 68],
    ]);
    expect(createTrimMarks(EMPTY, FRAME, undefined)).toBeNull();
  });

  it('doubles Japanese marks at the bleed and crosses the sides’ middles', () => {
    const one = square(EMPTY);
    const edit = createTrimMarks(one.photo, FRAME, undefined, {
      length: 20,
      japanese: true,
      bleed: 10,
    });
    const marks = lines(after(one.photo, edit), edit?.result ?? '');
    // Three a corner, two a side.
    expect(marks).toHaveLength(4 * 3 + 4 * 2);
    // The bleed's L at the top left: its corner 10 px out each way.
    expect(marks[2]).toEqual([
      [170, 90],
      [190, 90],
      [190, 70],
    ]);
  });
});
