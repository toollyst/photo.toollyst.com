import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  editStepProp,
  type PhotoDocument,
  paintedAllOver,
  paintedOn,
  paintShowsPlain,
  paintStroke,
  settleOn,
  strokesOn,
  TURN_TOOL,
  underPaint,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 300, height: 200 };
const line: Stroke = {
  erase: false,
  size: 5,
  points: [0.2, 0.2, 0.6, 0.5],
  color: '#cc2200',
  brush: { hardness: 40, opacity: 60 },
};
const how = { name: 'Paint', others: [] };
const painted = (photo: PhotoDocument, stroke = line) =>
  after(photo, paintStroke(photo, stroke, how));

describe('painting', () => {
  it('goes on a new layer first, then on that, each stroke one undo', () => {
    const one = painted(EMPTY);
    const two = painted(one, { ...line, color: '#0000ff' });
    expect(two.steps.length).toBe(one.steps.length);
    expect(strokesOn(paintedOn(two)).map(({ color }) => color)).toEqual([
      '#cc2200',
      '#0000ff',
    ]);
    expect(paintStroke(one, line, how)?.key).toBeUndefined();
  });

  it('takes nothing away where there is no paint', () => {
    expect(paintStroke(EMPTY, { ...line, erase: true }, how)).toBeNull();
    expect(paintedAllOver(EMPTY, { ...line, erase: true }, FRAME)).toBeNull();
  });

  it('shows as it is on a plain layer with nothing over it', () => {
    const photo = painted(EMPTY);
    expect(paintShowsPlain(EMPTY, line)).toBe(true);
    expect(paintShowsPlain(photo, line)).toBe(true);
    expect(paintShowsPlain(photo, { ...line, erase: true })).toBe(false);
    expect(
      paintShowsPlain(photo, { ...line, brush: { blend: 'multiply' } }),
    ).toBe(false);
  });

  it('doesn’t under another, or on a layer that is seen through', () => {
    const photo = painted(EMPTY);
    const step = paintedOn(photo);
    if (!step) throw new Error('no paint');
    for (const [prop, value] of [
      ['layer.opacity', 50],
      ['layer.blend', 'multiply'],
      ['layer.mask', 'rect'],
    ] as const) {
      const other = after(photo, editStepProp(photo, step.id, prop, value));
      expect(paintShowsPlain(other, line), prop).toBe(false);
    }
    const board = photo.steps.find(({ toolId }) => toolId === 'layer:board');
    if (!board) throw new Error('no layer');
    const clear = after(
      photo,
      editStepProp(photo, board.id, 'layer.opacity', 40),
    );
    expect(paintShowsPlain(clear, line)).toBe(false);

    const none = { ...photo, selection: { kind: 'output' } as const };
    const under = {
      ...after(
        none,
        addLayer(none, { toolId: 'layer:text', name: 'Text' }, []),
      ),
      selection: photo.selection,
    };
    expect(paintedOn(under)?.id).toBe(step.id);
    expect(paintShowsPlain(under, line)).toBe(false);
  });

  it('is told all over: after what is painted, in its color, at its blend', () => {
    const photo = painted(EMPTY);
    const all = paintedAllOver(
      photo,
      { ...line, brush: { ...line.brush, blend: 'behind', scatter: 90 } },
      FRAME,
    );
    const step = all?.steps.find(({ toolId }) => toolId === 'layer:paint');
    const strokes = strokesOn(step ?? null);
    expect(strokes[0]).toEqual(line);
    expect(strokes[1]).toMatchObject({
      color: '#cc2200',
      size: 600,
      brush: { hardness: 100, blend: 'behind' },
    });
    expect(strokes[1].brush?.scatter).toBeUndefined();
    expect(strokes[1].brush?.opacity).toBeUndefined();
  });
});

describe('what is under paint', () => {
  const text = { toolId: 'layer:text', name: 'Text' };

  it('is the photo without it, whether its layer is there yet or not', () => {
    const none = { ...EMPTY, selection: { kind: 'output' } as const };
    const photo = {
      ...after(none, addLayer(none, text, [])),
      selection: { kind: 'output' } as const,
    };
    const before = underPaint(photo, line);
    expect(before?.steps.map(({ id }) => id)).toEqual(
      photo.steps.map(({ id }) => id),
    );
    const one = painted(photo);
    const after1 = underPaint(one, line);
    expect(after1?.steps).toEqual(before?.steps);
    expect(underPaint(painted(one), line)?.steps).toEqual(before?.steps);
    expect(underPaint(none, { ...line, erase: true })).toBeNull();
  });
});

describe('a stroke on a photo that is turned', () => {
  /** Its stroke once the photo is turned as `values` say. */
  const turned = (stroke: Stroke, values: Record<string, unknown>) => {
    const photo = painted(EMPTY, stroke);
    const turn = { id: 'turn', enabled: true, toolId: TURN_TOOL, values };
    const { selection, steps } = photo;
    const next = settleOn(
      photo,
      {
        label: '',
        steps: [turn, ...steps],
        selection,
        result: undefined,
      },
      FRAME,
    );
    const step = next.steps.find(({ toolId }) => toolId === 'layer:paint');
    return strokesOn(step ?? null)[0];
  };
  const tip = '1x2:AP8=';

  it('turns a tip that is a picture, and mirrors it', () => {
    const stroke = { ...line, brush: { tip } };
    expect(turned(stroke, { rotate: 90 }).brush?.angle).toBeCloseTo(90);
    expect(turned(stroke, { flipH: true }).brush).toMatchObject({
      flipX: true,
    });
    const along = { ...line, brush: { tip, follow: true, angle: 20 } };
    expect(turned(along, { flipH: true }).brush).toMatchObject({
      flipY: true,
      angle: -20,
    });
    // One as wide as it is high is the same.
    expect(turned(line, { rotate: 90 }).brush).toEqual(line.brush);
  });

  it('has the pen lean the way it did on the picture', () => {
    const stroke = { ...line, tilt: [0.5, 0, 0, 1], brush: { tilt: 60 } };
    const right = turned(stroke, { rotate: 90 }).tilt ?? [];
    [0, 0.5, -1, 0].forEach((n, i) => {
      expect(right[i]).toBeCloseTo(n);
    });
    const over = turned(stroke, { flipH: true }).tilt ?? [];
    [-0.5, 0, 0, 1].forEach((n, i) => {
      expect(over[i]).toBeCloseTo(n);
    });
  });
});
