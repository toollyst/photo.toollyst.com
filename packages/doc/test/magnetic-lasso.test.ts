import { describe, expect, it } from 'vitest';

import {
  isFlowProblem,
  MAGNETIC_SIDE,
  magneticLassoFlow,
  type PhotoDocument,
} from '../src';
import { add, after, EMPTY } from './fixtures';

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
