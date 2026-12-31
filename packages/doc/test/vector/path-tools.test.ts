import {
  boxToImage,
  type FormValues,
  type PathData,
  type Placement,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  erasePaths,
  joinAlong,
  type PhotoDocument,
  pathStepOf,
  settle,
  smoothPaths,
} from '../../src';
import { EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

const add = (photo: PhotoDocument, values: FormValues) =>
  layered(photo, 'layer:path', { values });

/** A straight path across `from`–`to` (0–1 of the picture, at y 0.5), in a box round it. */
const across = (photo: PhotoDocument, from: number, to: number) =>
  add(photo, {
    path: [
      {
        closed: false,
        points: [
          { x: 0, y: 0.5 },
          { x: 1, y: 0.5 },
        ],
      },
    ] satisfies PathData,
    placement: { x: from, y: 0.4, width: to - from, height: 0.2, rotation: 0 },
    stroke: '#000000',
    strokeWidth: 1,
  });

/** Where a path layer's points are in the picture (0–1). */
const pointsOf = (photo: PhotoDocument, id: string) => {
  const found = pathStepOf(photo, id);
  return (found?.path ?? []).map((subpath) =>
    subpath.points.map((p) =>
      boxToImage(p, found?.placement as Placement, FRAME),
    ),
  );
};

describe('the Path Eraser', () => {
  it('cuts a gap where the drag passes, and takes a path it covers whole', () => {
    const { photo, id } = across(EMPTY, 0.1, 0.9);
    const edit = erasePaths(
      photo,
      {
        points: [
          { x: 0.5, y: 0.3 },
          { x: 0.5, y: 0.7 },
        ],
        size: 4,
      },
      FRAME,
    );
    expect(edit?.result).toEqual([id]);
    const after = settle(photo, edit as never);
    const [left, right] = pointsOf(after, id);
    // 4% of 500 px across: 10 px either side of x 500.
    expect(left.at(-1)?.x).toBeCloseTo(0.49, 4);
    expect(right[0].x).toBeCloseTo(0.51, 4);
    expect(left[0].x).toBeCloseTo(0.1, 4);

    const all = erasePaths(
      photo,
      {
        points: [
          { x: 0, y: 0.5 },
          { x: 1, y: 0.5 },
        ],
        size: 4,
      },
      FRAME,
    );
    const gone = settle(photo, all as never);
    expect(gone.steps.some((step) => step.id === id)).toBe(false);
  });

  it('leaves locked paths and those it misses', () => {
    const { photo, id } = across(EMPTY, 0.1, 0.9);
    const locked = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === id ? { ...step, locked: true } : step,
      ),
    };
    const drag = {
      points: [
        { x: 0.5, y: 0.3 },
        { x: 0.5, y: 0.7 },
      ],
      size: 4,
    };
    expect(erasePaths(locked, drag, FRAME)).toBeNull();
    expect(
      erasePaths(photo, { ...drag, points: [{ x: 0.5, y: 0.1 }] }, FRAME),
    ).toBeNull();
  });
});

describe('the Smooth tool', () => {
  it('takes out the points of a jagged line it passes over', () => {
    const zigzag = Array.from({ length: 21 }, (_, i) => ({
      x: i / 20,
      y: 0.5 + (i % 2 ? 0.02 : -0.02),
    }));
    const { photo, id } = add(EMPTY, {
      path: [{ closed: false, points: zigzag }] satisfies PathData,
      placement: { x: 0.1, y: 0.4, width: 0.8, height: 0.2, rotation: 0 },
      stroke: '#000000',
      strokeWidth: 1,
    });
    const edit = smoothPaths(
      photo,
      {
        points: [
          { x: 0.1, y: 0.5 },
          { x: 0.9, y: 0.5 },
        ],
        size: 6,
        smooth: 100,
      },
      FRAME,
    );
    expect(edit?.label).toBe('Smooth path');
    const [points] = pointsOf(settle(photo, edit as never), id);
    expect(points.length).toBeLessThan(10);
    expect(points[0].x).toBeCloseTo(0.1, 4);
    expect(points.at(-1)?.x).toBeCloseTo(0.9, 4);
  });
});

describe('the Join tool', () => {
  it('joins the two open ends a scrub passes between', () => {
    const first = across(EMPTY, 0.1, 0.4);
    const second = across(first.photo, 0.45, 0.9);
    const edit = joinAlong(
      second.photo,
      {
        points: [
          { x: 0.39, y: 0.5 },
          { x: 0.46, y: 0.5 },
        ],
        size: 6,
      },
      FRAME,
    );
    expect(edit?.label).toBe('Join');
    const after = settle(second.photo, edit as never);
    const paths = after.steps.filter((step) => step.toolId === 'layer:path');
    expect(paths).toHaveLength(1);
    const [points] = pointsOf(after, paths[0].id);
    expect(points.map((p) => Math.round(p.x * 100) / 100)).toEqual([
      0.1, 0.4, 0.45, 0.9,
    ]);
    // Nowhere near two ends.
    expect(
      joinAlong(second.photo, { points: [{ x: 0.7, y: 0.5 }], size: 6 }, FRAME),
    ).toBeNull();
  });
});
