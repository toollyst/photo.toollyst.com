import type { Paper, PathData } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  blobBrushFlow,
  eraseShapesFlow,
  type Flow,
  isFlowProblem,
  type PhotoDocument,
  pencilFlow,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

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
