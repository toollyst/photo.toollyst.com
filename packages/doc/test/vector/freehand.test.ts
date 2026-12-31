import type { Paper, PathData } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  blobBrushFlow,
  curvatureFlow,
  eraseShapesFlow,
  type Flow,
  isFlowProblem,
  type PhotoDocument,
  pencilFlow,
  shaperFlow,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const ports = {
  frame: FRAME,
  paper: async () => paper as unknown as Paper,
};

async function done<R>(flow: Promise<Flow<R>>, photo: PhotoDocument) {
  const got = await flow;
  if (isFlowProblem(got)) throw new Error(got.problem);
  const edit = got.make(photo, []);
  return { photo: after(photo, edit), result: edit?.result as R };
}

const paths = (photo: PhotoDocument) =>
  photo.steps.filter((step) => step.toolId === 'layer:path');

/** A wobbly hand-drawn line across the picture: many points. */
const wobbly = Array.from({ length: 120 }, (_, i) => ({
  x: 0.1 + (i / 119) * 0.8,
  y: 0.5 + Math.sin(i / 8) * 0.1 + ((i * 7919) % 13) / 4000,
}));

/** A circle drawn by hand, ending where it began. */
const circle = Array.from({ length: 80 }, (_, i) => {
  const a = (i / 79) * Math.PI * 2;
  return { x: 0.5 + Math.cos(a) * 0.15, y: 0.5 + Math.sin(a) * 0.3 };
});

describe('curvature', () => {
  it('draws a closed, round path through points clicked round a circle, back at the first', async () => {
    // Round in pixels on a 2:1 picture: half as far across in 0–1.
    const clicked = [0, 1, 2, 3, 0].map((k) => {
      const a = (k * Math.PI) / 2;
      return { x: 0.5 + Math.cos(a) * 0.15, y: 0.5 + Math.sin(a) * 0.3 };
    });
    const { photo, result } = await done(
      curvatureFlow(
        EMPTY,
        { points: clicked, color: '#204060', width: 0.4, fill: '#ffcc00' },
        ports,
      ),
      EMPTY,
    );
    const [path] = paths(photo);
    expect(path.id).toBe(result);
    expect(path.values).toMatchObject({
      stroke: '#204060',
      strokeWidth: 0.4,
      fill: '#ffcc00',
    });
    const [sub] = path.values.path as PathData;
    expect(sub.closed).toBe(true);
    expect(sub.points).toHaveLength(4);
    expect(sub.points.every((point) => point.in && point.out)).toBe(true);
    // The box of a circle 300 px across.
    const placement = path.values.placement as {
      width: number;
      height: number;
    };
    expect(placement.width * FRAME.width).toBeCloseTo(300, 0);
    expect(placement.height * FRAME.height).toBeCloseTo(300, 0);
  });

  it('keeps a corner where a point is given twice, and stays open unless closed', async () => {
    const { photo } = await done(
      curvatureFlow(
        EMPTY,
        {
          points: [
            { x: 0.1, y: 0.5 },
            { x: 0.3, y: 0.3 },
            { x: 0.5, y: 0.5 },
            { x: 0.5, y: 0.5 },
            { x: 0.7, y: 0.3 },
          ],
          color: '#000000',
          width: 0.5,
          fill: '#ff0000',
        },
        ports,
      ),
      EMPTY,
    );
    const [path] = paths(photo);
    const [sub] = path.values.path as PathData;
    expect(sub.closed).toBe(false);
    expect(path.values.fill).toBe('transparent');
    expect(sub.points[2].in ?? sub.points[2].out).toBeUndefined();
    const got = await curvatureFlow(
      EMPTY,
      { points: [{ x: 0.2, y: 0.2 }], color: '#000000', width: 1 },
      ports,
    );
    expect(isFlowProblem(got) && got.problem).toBe('nothing');
  });
});

describe('pencil', () => {
  it('fits a hand-drawn line to a few curves, smoother with more smoothing', async () => {
    const pointsOf = async (smooth: number) => {
      const { photo } = await done(
        pencilFlow(
          EMPTY,
          { points: wobbly, color: '#112233', width: 0.5, smooth },
          ports,
        ),
        EMPTY,
      );
      const [path] = paths(photo);
      expect(path.values).toMatchObject({
        stroke: '#112233',
        strokeWidth: 0.5,
        fill: 'transparent',
      });
      return (path.values.path as PathData)[0];
    };
    const close = await pointsOf(0);
    const smooth = await pointsOf(100);
    expect(close.closed).toBe(false);
    expect(close.points.length).toBeLessThan(wobbly.length / 2);
    expect(smooth.points.length).toBeLessThan(close.points.length);
  });

  it('closes a line that ends where it began, filled when asked', async () => {
    const { photo } = await done(
      pencilFlow(
        EMPTY,
        { points: circle, color: '#000000', width: 0.3, fill: '#ff0000' },
        ports,
      ),
      EMPTY,
    );
    const [path] = paths(photo);
    expect((path.values.path as PathData)[0].closed).toBe(true);
    expect(path.values.fill).toBe('#ff0000');
    const one = await pencilFlow(
      EMPTY,
      { points: [{ x: 0.5, y: 0.5 }], color: '#000000', width: 1 },
      ports,
    );
    expect(one).toEqual({ problem: 'nothing' });
  });

  it('keeps what the pen said along the line, for a brush to vary by', async () => {
    const pressed = wobbly.map((point, i) => ({
      ...point,
      pressure: i / (wobbly.length - 1),
    }));
    const { photo } = await done(
      pencilFlow(EMPTY, { points: pressed, color: '#000000', width: 1 }, ports),
      EMPTY,
    );
    const pen = paths(photo)[0].values.brushPen as {
      at: number;
      pressure: number;
    }[];
    expect(pen[0]).toEqual({ at: 0, pressure: 0 });
    expect(pen.at(-1)).toEqual({ at: 100, pressure: 1 });
    // Without a pen, nothing kept.
    const { photo: plain } = await done(
      pencilFlow(EMPTY, { points: wobbly, color: '#000000', width: 1 }, ports),
      EMPTY,
    );
    expect(paths(plain)[0].values.brushPen ?? []).toEqual([]);
  });
});

describe('blob brush', () => {
  const stroke = (y: number, from = 0.1, to = 0.5) =>
    Array.from({ length: 20 }, (_, i) => ({
      x: from + ((to - from) * i) / 19,
      y,
    }));

  it('paints a filled shape, joined with the shapes of its color it touches', async () => {
    const first = await done(
      blobBrushFlow(
        EMPTY,
        { points: stroke(0.3), color: '#ff0000', size: 4 },
        ports,
      ),
      EMPTY,
    );
    expect(paths(first.photo)).toHaveLength(1);
    expect(paths(first.photo)[0].values).toMatchObject({
      fill: '#ff0000',
      strokeWidth: 0,
    });
    // Crossing it in the same color: one shape.
    const crossing = Array.from({ length: 20 }, (_, i) => ({
      x: 0.3,
      y: 0.1 + (0.4 * i) / 19,
    }));
    const joined = await done(
      blobBrushFlow(
        first.photo,
        { points: crossing, color: '#FF0000', size: 4 },
        ports,
      ),
      first.photo,
    );
    expect(paths(joined.photo)).toHaveLength(1);
    // Another color, or apart: a shape of its own.
    const apart = await done(
      blobBrushFlow(
        joined.photo,
        { points: stroke(0.9), color: '#ff0000', size: 4 },
        ports,
      ),
      joined.photo,
    );
    expect(paths(apart.photo)).toHaveLength(2);
    const blue = await done(
      blobBrushFlow(
        joined.photo,
        { points: crossing, color: '#0000ff', size: 4 },
        ports,
      ),
      joined.photo,
    );
    expect(paths(blue.photo)).toHaveLength(2);
  });
});

describe('eraser on shapes', () => {
  it('takes a stroke out of the shapes it crosses; a shape wholly erased goes', async () => {
    const big = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: '#00ff00',
        placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.8, rotation: 0 },
      },
    });
    const small = layered(big.photo, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: '#0000ff',
        placement: { x: 0.7, y: 0.45, width: 0.02, height: 0.04, rotation: 0 },
      },
    });
    const across = Array.from({ length: 30 }, (_, i) => ({
      x: 0.05 + (0.9 * i) / 29,
      y: 0.5,
    }));
    const { photo, result } = await done(
      eraseShapesFlow(small.photo, { points: across, size: 10 }, ports),
      small.photo,
    );
    // The big one, cut in two, is a path; the small one is gone.
    expect(result).toHaveLength(1);
    const [cut] = paths(photo);
    expect((cut.values.path as PathData).length).toBe(2);
    expect(photo.steps.some((step) => step.id === small.id)).toBe(false);
    const missed = await eraseShapesFlow(
      small.photo,
      { points: [{ x: 0.95, y: 0.05 }], size: 1 },
      ports,
    );
    expect(missed).toEqual({ problem: 'empty' });
  });
});

describe('shaper', () => {
  /** Points along a ring of corners (pixels of FRAME), as a hand draws: 0–1 of it, wobbling a little. */
  const drawn = (corners: { x: number; y: number }[], each = 20) =>
    corners.flatMap((a, i) => {
      const b = corners[(i + 1) % corners.length];
      return Array.from({ length: each }, (_, k) => {
        const t = k / each;
        const wobble = (((i * each + k) * 7919) % 7) / 7 - 0.5;
        return {
          x: (a.x + (b.x - a.x) * t + wobble) / FRAME.width,
          y: (a.y + (b.y - a.y) * t + wobble) / FRAME.height,
        };
      });
    });
  const shapes = (photo: PhotoDocument) =>
    photo.steps.filter((step) => step.toolId === 'layer:shape');

  it('makes a rough circle a circle, true and level, outlined in the color', async () => {
    const { photo, result } = await done(
      Promise.resolve(
        shaperFlow(EMPTY, { points: circle, color: '#ff0000' }, ports),
      ),
      EMPTY,
    );
    const [made] = shapes(photo);
    expect(result).toEqual([made.id]);
    expect(made.values).toMatchObject({
      shape: 'ellipse',
      stroke: '#ff0000',
      strokeWidth: 0.5,
      fill: 'transparent',
    });
    const box = made.values.placement as Record<string, number>;
    // 300 px across both ways: a circle.
    expect(box.width * FRAME.width).toBeCloseTo(300, -1);
    expect(box.height * FRAME.height).toBeCloseTo(box.width * FRAME.width, 3);
    expect(box.rotation).toBe(0);
    expect(box.x + box.width / 2).toBeCloseTo(0.5, 2);
  });

  it('makes a turned box a turned rectangle, and a triangle a path of three corners', async () => {
    const turn = (30 * Math.PI) / 180;
    const corner = (x: number, y: number) => ({
      x: 500 + x * Math.cos(turn) - y * Math.sin(turn),
      y: 250 + x * Math.sin(turn) + y * Math.cos(turn),
    });
    const rect = drawn([
      corner(-150, -60),
      corner(150, -60),
      corner(150, 60),
      corner(-150, 60),
    ]);
    const { photo } = await done(
      Promise.resolve(
        shaperFlow(
          EMPTY,
          { points: [...rect, rect[0]], color: '#000000', fill: '#00ff00' },
          ports,
        ),
      ),
      EMPTY,
    );
    const [made] = shapes(photo);
    expect(made.values).toMatchObject({ shape: 'rect', fill: '#00ff00' });
    const box = made.values.placement as Record<string, number>;
    expect(box.rotation).toBeCloseTo(30, 0);
    expect(box.width * FRAME.width).toBeCloseTo(300, -1);
    expect(box.height * FRAME.height).toBeCloseTo(120, -1);

    const triangle = drawn([
      { x: 500, y: 100 },
      { x: 650, y: 400 },
      { x: 350, y: 400 },
    ]);
    const three = await done(
      Promise.resolve(
        shaperFlow(
          EMPTY,
          { points: [...triangle, triangle[0]], color: '#000000' },
          ports,
        ),
      ),
      EMPTY,
    );
    const [path] = paths(three.photo);
    const [ring] = path.values.path as PathData;
    expect(ring.closed).toBe(true);
    expect(ring.points).toHaveLength(3);
  });

  it('makes a nearly level stroke a level line, and a scribble nothing', async () => {
    const stroke = Array.from({ length: 30 }, (_, i) => ({
      x: 0.2 + (i / 29) * 0.6,
      y: 0.5 + (i / 29) * 0.03,
    }));
    const { photo } = await done(
      Promise.resolve(
        shaperFlow(
          EMPTY,
          { points: stroke, color: '#0000ff', width: 1 },
          ports,
        ),
      ),
      EMPTY,
    );
    const [line] = shapes(photo);
    expect(line.values).toMatchObject({
      shape: 'line',
      stroke: '#0000ff',
      strokeWidth: 1,
    });
    const box = line.values.placement as Record<string, number>;
    expect(box.rotation).toBe(0);
    expect(box.width * FRAME.width).toBeCloseTo(600, -1);
    // A scribble that wanders off and doesn't come back.
    const scribble = Array.from({ length: 60 }, (_, i) => ({
      x: 0.2 + (i / 59) * 0.4,
      y: 0.5 + Math.sin(i / 5) * 0.35,
    }));
    expect(
      await shaperFlow(EMPTY, { points: scribble, color: '#000000' }, ports),
    ).toEqual({ problem: 'empty' });
  });

  describe('scribbled over shapes', () => {
    // Two squares, 200 px each, overlapping by half; a third far right.
    const one = layered(EMPTY, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: '#ff0000',
        placement: { x: 0.1, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
      },
    });
    const two = layered(one.photo, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: '#0000ff',
        placement: { x: 0.2, y: 0.4, width: 0.2, height: 0.4, rotation: 0 },
      },
    });
    const three = layered(two.photo, 'layer:shape', {
      values: {
        shape: 'rect',
        fill: '#00ff00',
        placement: { x: 0.7, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
      },
    });
    const SHAPES = three.photo;
    /** A scribble between two points (pixels of FRAME), as 0–1: back and forth 30 px across its way. */
    const zigzag = (from: [number, number], to: [number, number]) => {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const across = [-(to[1] - from[1]) / length, (to[0] - from[0]) / length];
      return Array.from({ length: 13 }, (_, i) => {
        const swing = i % 2 ? 30 : -30;
        return {
          x:
            (from[0] + ((to[0] - from[0]) * i) / 12 + across[0] * swing) / 1000,
          y: (from[1] + ((to[1] - from[1]) * i) / 12 + across[1] * swing) / 500,
        };
      });
    };
    const scribbled = (from: [number, number], to: [number, number]) =>
      done(
        shaperFlow(
          SHAPES,
          { points: zigzag(from, to), color: '#000000' },
          ports,
        ),
        SHAPES,
      );

    it('punches out where two overlap, as paths in their places', async () => {
      const { photo, result } = await scribbled([230, 230], [270, 270]);
      expect(result).toHaveLength(2);
      expect(paths(photo)).toHaveLength(2);
      // The third, not scribbled on, is left a shape.
      expect(shapes(photo).map((step) => step.id)).toEqual([three.id]);
    });

    it('merges the regions it crosses, in the color it began in', async () => {
      const { photo, result } = await scribbled([350, 350], [150, 150]);
      expect(result).toHaveLength(1);
      const [merged] = paths(photo);
      expect(merged.values.fill).toBe('#0000ff');
      expect(shapes(photo)).toHaveLength(1);
    });

    it('takes a shape alone away, one undo', async () => {
      const { photo, result } = await scribbled([720, 120], [880, 280]);
      expect(result).toEqual([]);
      expect(photo.steps.some((step) => step.id === three.id)).toBe(false);
      expect(shapes(photo)).toHaveLength(2);
    });
  });
});
