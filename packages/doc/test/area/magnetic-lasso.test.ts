import type { Paper } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  isFlowProblem,
  MAGNETIC_SIDE,
  magneticLassoFlow,
  magneticPenFlow,
  type PhotoDocument,
} from '../../src';
import { add, after, EMPTY } from '../fixtures';

const S = 100;

/** A window that draws a dark square (x and y 25–74) on white, whatever the document. */
function squareWindow() {
  const drawn: Pick<PhotoDocument, 'steps' | 'groups'>[] = [];
  return {
    drawn,
    ports: {
      pixels: async (
        document: Pick<PhotoDocument, 'steps' | 'groups'>,
        side: number,
      ) => {
        drawn.push(document);
        expect(side).toBe(MAGNETIC_SIDE);
        const data = new Uint8ClampedArray(S * S * 4);
        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            const inside = x >= 25 && x < 75 && y >= 25 && y < 75;
            data.set(
              inside ? [20, 20, 20, 255] : [255, 255, 255, 255],
              (y * S + x) * 4,
            );
          }
        }
        return { width: S, height: S, data };
      },
    },
  };
}

describe('magneticLassoFlow', () => {
  it('selects the outline that keeps to the edges between the points', async () => {
    const { ports } = squareWindow();
    const flow = await magneticLassoFlow(
      EMPTY,
      {
        points: [
          { x: 0.22, y: 0.27 },
          { x: 0.77, y: 0.23 },
          { x: 0.72, y: 0.78 },
          { x: 0.26, y: 0.73 },
        ],
        width: 6,
      },
      ports,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const photo = after(EMPTY, flow.make(EMPTY, []));
    const shape = photo.area?.parts[0].shape;
    expect(shape?.kind).toBe('lasso');
    if (shape?.kind !== 'lasso') return;
    const xs = shape.path[0].points.map((point) => point.x);
    const ys = shape.path[0].points.map((point) => point.y);
    // The square's edges, 0.25 and 0.75, within a pixel.
    expect(Math.min(...xs)).toBeCloseTo(0.25, 1);
    expect(Math.max(...xs)).toBeCloseTo(0.75, 1);
    expect(Math.min(...ys)).toBeCloseTo(0.25, 1);
    expect(Math.max(...ys)).toBeCloseTo(0.75, 1);
    for (const value of [...xs, ...ys]) {
      expect(
        Math.min(Math.abs(value - 0.25), Math.abs(value - 0.75)),
      ).toBeLessThan(0.02);
    }
  });

  it('follows one layer alone when asked', async () => {
    const photo = add(EMPTY, 'layer:fill');
    const id = photo.steps[photo.steps.length - 1].id;
    const { ports, drawn } = squareWindow();
    const flow = await magneticLassoFlow(
      photo,
      {
        points: [
          { x: 0.2, y: 0.2 },
          { x: 0.8, y: 0.2 },
          { x: 0.5, y: 0.8 },
        ],
        from: id,
      },
      ports,
    );
    expect(isFlowProblem(flow)).toBe(false);
    expect(drawn).toHaveLength(1);
  });

  it('has nothing to select from fewer than three points or no such layer', async () => {
    const { ports, drawn } = squareWindow();
    const two = [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
    ];
    expect(await magneticLassoFlow(EMPTY, { points: two }, ports)).toEqual({
      problem: 'nothing',
    });
    expect(
      await magneticLassoFlow(
        EMPTY,
        { points: [...two, { x: 0.5, y: 0.8 }], from: 'no-such' },
        ports,
      ),
    ).toEqual({ problem: 'nothing' });
    expect(drawn).toHaveLength(0);
  });
});

describe('magneticPenFlow', () => {
  const pen = () => {
    const { ports } = squareWindow();
    return {
      ...ports,
      frame: { width: 1000, height: 1000 },
      paper: async () => paper as unknown as Paper,
    };
  };

  it('draws a path along the edges, a few curves, closed and filled', async () => {
    const flow = await magneticPenFlow(
      EMPTY,
      {
        points: [
          { x: 0.22, y: 0.27 },
          { x: 0.77, y: 0.23 },
          { x: 0.72, y: 0.78 },
          { x: 0.26, y: 0.73 },
        ],
        width: 6,
        color: '#ff0000',
        stroke: 0.5,
        fill: '#00ff00',
      },
      pen(),
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const made = flow.make(EMPTY, []);
    const photo = after(EMPTY, made);
    const step = photo.steps.find((each) => each.id === made?.result);
    expect(step?.toolId).toBe('layer:path');
    expect(step?.values).toMatchObject({
      stroke: '#ff0000',
      fill: '#00ff00',
      strokeWidth: 0.5,
    });
    // Its box the square's, 25–75% of the picture, within a pixel.
    const box = step?.values.placement as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    expect(box.x).toBeCloseTo(0.25, 1);
    expect(box.y).toBeCloseTo(0.25, 1);
    expect(box.x + box.width).toBeCloseTo(0.75, 1);
    expect(box.y + box.height).toBeCloseTo(0.75, 1);
    const [subpath] = (step?.values.path ?? []) as {
      closed: boolean;
      points: unknown[];
    }[];
    expect(subpath.closed).toBe(true);
    // A few curves, not a point per pixel.
    expect(subpath.points.length).toBeLessThan(20);
  });

  it('leaves an open line open, from the first point to the last', async () => {
    const flow = await magneticPenFlow(
      EMPTY,
      {
        points: [
          { x: 0.4, y: 0.22 },
          { x: 0.78, y: 0.3 },
          { x: 0.72, y: 0.7 },
        ],
        width: 6,
        color: '#000000',
        stroke: 0.5,
        fill: '#00ff00',
        closed: false,
      },
      pen(),
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const made = flow.make(EMPTY, []);
    const step = after(EMPTY, made).steps.find(
      (each) => each.id === made?.result,
    );
    const [subpath] = (step?.values.path ?? []) as { closed: boolean }[];
    expect(subpath.closed).toBe(false);
    expect(step?.values.fill).toBe('transparent');
    const box = step?.values.placement as { x: number; width: number };
    // Along the top and down the right side: never back to the left edge.
    expect(box.x).toBeGreaterThan(0.35);
    expect(box.x + box.width).toBeCloseTo(0.75, 1);
  });

  it('needs two points', async () => {
    expect(
      await magneticPenFlow(
        EMPTY,
        { points: [{ x: 0.5, y: 0.5 }], color: '#000000', stroke: 1 },
        pen(),
      ),
    ).toEqual({ problem: 'nothing' });
  });
});
