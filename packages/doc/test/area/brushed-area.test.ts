import type { Stroke } from '@photo/engine';
import { describe, expect, it, vi } from 'vitest';

import {
  brushArea,
  brushFlow,
  featherArea,
  isFlowProblem,
  selectArea,
} from '../../src';
import { add, after, EMPTY } from '../fixtures';

const stroke = (x: number, erase = false): Stroke => ({
  points: [x, 0.5, Math.round((x + 0.1) * 10) / 10, 0.5],
  size: 5,
  erase,
});
const RECT = {
  kind: 'rect' as const,
  rect: { x: 0, y: 0, width: 0.5, height: 1 },
};
const quick = (x: number, erase = false) => ({
  brush: 'quick' as const,
  strokes: [stroke(x, erase)],
});

describe('selecting with a brush', () => {
  it('is one shape however many strokes come one after another, those that take away too', () => {
    const one = after(EMPTY, brushArea(EMPTY, quick(0.1)));
    expect(one.area?.parts).toMatchObject([
      {
        op: 'add',
        shape: { kind: 'quick', over: true, strokes: [stroke(0.1)] },
      },
    ]);
    const two = after(one, brushArea(one, quick(0.3)));
    const three = after(two, brushArea(two, quick(0.2, true)));
    expect(three.area?.parts).toHaveLength(1);
    expect(three.area?.parts[0].shape).toMatchObject({
      strokes: [stroke(0.1), stroke(0.3), stroke(0.2, true)],
    });
  });

  it('says what it did', () => {
    expect(brushArea(EMPTY, quick(0.1))?.label).toBe('Select');
    const one = after(EMPTY, brushArea(EMPTY, quick(0.1)));
    expect(brushArea(one, quick(0.3))?.label).toBe('Add to selection');
    expect(brushArea(one, quick(0.3, true))?.label).toBe(
      'Subtract from selection',
    );
  });

  it('goes on what is selected already, and takes from that too', () => {
    const box = after(EMPTY, selectArea(EMPTY, RECT));
    const less = after(box, brushArea(box, quick(0.2, true)));
    expect(less.area?.parts.map(({ shape }) => shape.kind)).toEqual([
      'rect',
      'quick',
    ]);
    // Softened, it is kept as it is and painted on.
    const soft = after(less, featherArea(less, 3, { width: 100, height: 80 }));
    const more = after(soft, brushArea(soft, quick(0.7)));
    expect(more.area).toMatchObject({
      feather: 0,
      parts: [
        { shape: { kind: 'area', area: soft.area } },
        { shape: { kind: 'quick' } },
      ],
    });
  });

  it('is another shape with another brush, or on another picture', () => {
    const one = after(EMPTY, brushArea(EMPTY, quick(0.1)));
    const painted = after(
      one,
      brushArea(one, { brush: 'paint', strokes: [stroke(0.4)] }),
    );
    expect(painted.area?.parts.map(({ shape }) => shape.kind)).toEqual([
      'quick',
      'paint',
    ]);
    const changed = add(one, 'layer:adjust', { values: { exposure: 20 } });
    const again = after(changed, brushArea(changed, quick(0.3)));
    expect(again.area?.parts).toHaveLength(2);
  });

  it('takes nothing from no selection, and is the other way round as an agent takes away', () => {
    expect(brushArea(EMPTY, quick(0.1, true))).toBeNull();
    expect(brushArea(EMPTY, { ...quick(0.1), change: 'subtract' })).toBeNull();
    const one = after(EMPTY, brushArea(EMPTY, quick(0.1)));
    expect(
      after(one, brushArea(one, { ...quick(0.3), change: 'subtract' })).area,
    ).toEqual(after(one, brushArea(one, quick(0.3, true))).area);
    expect(
      after(one, brushArea(one, { ...quick(0.3), change: 'replace' })).area
        ?.parts[0].shape,
    ).toMatchObject({ strokes: [stroke(0.3)] });
    expect(
      after(one, brushArea(one, { ...quick(0.3), change: 'intersect' })).area
        ?.parts[1],
    ).toMatchObject({ op: 'intersect', shape: { kind: 'area' } });
  });

  it('asks what is under each new stroke of a thing before it is selected, of all before it', async () => {
    const answer = vi.fn(async () => ({}) as never);
    const one = after(
      EMPTY,
      brushArea(EMPTY, { brush: 'object', strokes: [stroke(0.1)] }),
    );
    const made = await brushFlow(
      one,
      { brush: 'object', strokes: [stroke(0.6, true)] },
      { answer },
    );
    if (isFlowProblem(made)) throw new Error('not made');
    expect(answer).toHaveBeenCalledTimes(1);
    const [[job]] = answer.mock.calls as unknown as [[{ ask: unknown }]];
    expect(job.ask).toEqual({
      kind: 'object',
      under: {
        is: [0.6, 0.65, 0.7].map((x) => ({ x: expect.closeTo(x, 6), y: 0.5 })),
        not: [{ x: expect.closeTo(0.15, 6), y: 0.5 }],
      },
    });
    expect(made.make(one, [])?.area?.parts[0].shape).toMatchObject({
      kind: 'object',
      over: true,
      strokes: [stroke(0.1), stroke(0.6, true)],
    });
    // The selection changed meanwhile: it isn't made.
    const other = after(one, selectArea(one, RECT));
    expect(made.make(other, [])).toBeNull();
    // A layer put on meanwhile is none of what it looks at.
    const layered = add(one, 'layer:text');
    expect(made.make(layered, [])).not.toBeNull();
  });
});
