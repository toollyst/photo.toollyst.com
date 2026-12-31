import {
  type PathData,
  type PathXY,
  type Placement,
  shiftPoints,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  extendPath,
  type PhotoDocument,
  pathOnPicture,
  putPathOnPicture,
  settle,
} from '../../src';
import { EMPTY, layered } from '../fixtures';

const FRAME = { width: 4000, height: 3000 };

/** Three points, the middle one a curve, in a box over most of the picture. */
const PATH: PathData = [
  {
    closed: false,
    points: [
      { x: 0, y: 0 },
      { x: 0.5, y: 1, in: { x: 0.2, y: 1 }, out: { x: 0.8, y: 1 } },
      { x: 1, y: 0.2 },
    ],
  },
];
const BOX = { x: 0.1, y: 0.2, width: 0.7, height: 0.5 };

/** Each turned, mirrored and slanted its own way. */
const PLACES: Record<string, Placement> = {
  upright: { ...BOX, rotation: 0 },
  turned: { ...BOX, rotation: 17.33 },
  mirrored: { ...BOX, rotation: -41.27, flipX: true },
  slanted: { ...BOX, rotation: 5.07, skewX: 12.5, skewY: -3 },
};

const placed = (placement: Placement) =>
  layered(EMPTY, 'layer:path', { values: { path: PATH, placement } });

const near = (points: PathXY[] = [], to: PathXY[] = []) =>
  Math.max(
    ...points.map((p, i) => Math.hypot(p.x - to[i].x, p.y - to[i].y)),
    points.length === to.length ? 0 : Number.POSITIVE_INFINITY,
  );

const after = (photo: PhotoDocument, edit: unknown) =>
  settle(photo, edit as never);

describe('a path’s points on the picture', () => {
  it.each(Object.entries(PLACES))(
    'one moved far leaves the others where they are: %s',
    (_, placement) => {
      const { photo, id } = placed(placement);
      let now = photo;
      let points = pathOnPicture(now, id, FRAME) as PathData;
      // Out of its box and back, many times: nothing creeps.
      for (let i = 0; i < 40; i++) {
        const next = shiftPoints(
          points,
          [{ subpath: 0, point: 2 }],
          i % 2 ? -900 : 900,
          i % 2 ? 700 : -700,
        );
        now = after(now, putPathOnPicture(now, id, next, FRAME));
        const read = pathOnPicture(now, id, FRAME) as PathData;
        expect(near(read[0].points, next[0].points)).toBeLessThan(0.1);
        points = read;
      }
      const first = pathOnPicture(photo, id, FRAME) as PathData;
      expect(near(points[0].points, first[0].points)).toBeLessThan(0.5);
      const step = now.steps.find((each) => each.id === id);
      expect(step?.values.placement).toMatchObject({
        rotation: placement.rotation,
        ...(placement.skewX ? { skewX: placement.skewX } : {}),
        ...(placement.flipX ? { flipX: true } : {}),
      });
    },
  );

  it('carried on by the pen, what was drawn stays where it was', () => {
    const { photo, id } = placed(PLACES.turned);
    const was = (pathOnPicture(photo, id, FRAME) as PathData)[0].points;
    const end = was[2];
    const to01 = ({ x, y }: PathXY) => ({
      x: x / FRAME.width,
      y: y / FRAME.height,
    });
    const next = after(
      photo,
      extendPath(
        photo,
        id,
        { subpath: 0, end: 'end', points: [to01(end), { x: 0.99, y: 0.01 }] },
        FRAME,
      ),
    );
    const now = (pathOnPicture(next, id, FRAME) as PathData)[0].points;
    expect(near(now, [...was, { x: 3960, y: 30 }])).toBeLessThan(0.1);
  });

  it('makes a path of a shape, with its look, in its place', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: '#cfc7ff',
        placement: { ...BOX, rotation: 17.33 },
      },
    });
    const outline = pathOnPicture(photo, id, FRAME) as PathData;
    const next = shiftPoints(outline, [{ subpath: 0, point: 0 }], 30, 40);
    const edit = putPathOnPicture(photo, id, next, FRAME);
    const made = after(photo, edit).steps.find(
      (each) => each.id === edit?.result,
    );
    expect(edit?.result).not.toBe(id);
    expect(made).toMatchObject({
      toolId: 'layer:path',
      values: { fill: '#cfc7ff' },
    });
    const read = pathOnPicture(after(photo, edit), String(edit?.result), FRAME);
    expect(near(read?.[0].points, next[0].points)).toBeLessThan(0.1);
  });

  it('is nothing for text, a locked layer or no points at all', () => {
    const text = layered(EMPTY, 'layer:text', {});
    expect(pathOnPicture(text.photo, text.id, FRAME)).toBeNull();
    const { photo, id } = placed(PLACES.upright);
    expect(putPathOnPicture(photo, id, [], FRAME)).toBeNull();
    const locked = {
      ...photo,
      steps: photo.steps.map((each) => ({ ...each, locked: true })),
    };
    expect(putPathOnPicture(locked, id, PATH, FRAME)).toBeNull();
  });
});
