import { describe, expect, it } from 'vitest';

import {
  type Area,
  type AreaShape,
  changeLooks,
  edgeLimits,
  isAreaAlone,
  newAreaModify,
  normalizeArea,
  normalizeAreaModify,
} from '../../src/core/area/area';
import { transformArea } from '../../src/core/area/area-transform';
import { autoEdge } from '../../src/selection/edging/auto';

const FRAME = { width: 6000, height: 4000 };

const area = (shape: AreaShape, more: Partial<Area> = {}): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
  ...more,
});
const RECT: AreaShape = {
  kind: 'rect',
  rect: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
};
const EDGE = {
  kind: 'edge',
  specks: 0,
  even: 0,
  radius: 0,
  contrast: 0,
  move: 0,
} as const;

describe('an edge refined, as it is kept', () => {
  it('has only what is said of it, and is no change when nothing is', () => {
    expect(normalizeAreaModify({ kind: 'edge' })).toBeNull();
    expect(normalizeAreaModify({ kind: 'edge', upTo: 'step' })).toBeNull();
    expect(normalizeAreaModify({ kind: 'edge', move: -0.05 })).toEqual({
      ...EDGE,
      move: -0.05,
    });
    // An old edge's names say nothing here: they were shares of its radius.
    expect(
      normalizeAreaModify({ kind: 'edge', radius: 1, smooth: 50, shift: 50 }),
    ).toEqual({ ...EDGE, radius: 1 });
    const stroke = { brush: 'find', size: 2, points: [0.1234567, 0.5, 0.2] };
    expect(
      normalizeAreaModify({
        kind: 'edge',
        strokes: [stroke, { ...stroke, brush: 'smudge' }, { brush: 'add' }],
      }),
    ).toEqual({
      ...EDGE,
      strokes: [{ brush: 'find', size: 2, points: [0.123457, 0.5] }],
    });
  });

  it('is given no more than Photoshop’s lengths, or a share where that is more; what is kept is never cut', () => {
    // 1000 px on the shorter side: 250, 500 and 1000 px are 25, 50 and 100 %.
    expect(edgeLimits(1000)).toMatchObject({
      radius: 25,
      move: 50,
      even: 50,
      feather: 100,
    });
    expect(edgeLimits(10_000)).toMatchObject({
      radius: 10,
      move: 25,
      feather: 50,
    });
    const long = {
      kind: 'edge',
      radius: 80,
      even: 80,
      specks: 80,
      move: -80,
    } as const;
    expect(newAreaModify(long, 1000)).toMatchObject({
      radius: 25,
      even: 50,
      specks: 50,
      move: -50,
    });
    expect(normalizeAreaModify(long)).toMatchObject(long);
    expect(newAreaModify({ kind: 'expand', amount: 80 }, 1000)).toEqual({
      kind: 'expand',
      amount: 50,
    });
    for (const kept of [
      { kind: 'expand', amount: 166.7 },
      { kind: 'refine', radius: 66.7, smooth: 1, contrast: 2, shift: 3 },
    ]) {
      expect(normalizeAreaModify(kept)).toEqual(kept);
    }
  });

  it('looks at the picture only where it is found again', () => {
    const edge = (more: object) =>
      normalizeAreaModify({ kind: 'edge', move: 1, ...more });
    const looks = (more: object) => {
      const change = edge(more);
      return change && changeLooks(change);
    };
    const stroke = (brush: string) => ({
      strokes: [{ brush, size: 1, points: [0.5, 0.5] }],
    });
    expect(looks({})).toBe(false);
    expect(looks(stroke('add'))).toBe(false);
    expect(looks(stroke('find'))).toBe(true);
    expect(looks({ radius: 0.1 })).toBe(true);
    const drawn = normalizeArea(area(RECT, { modify: [edge({})] as never }));
    expect(drawn && isAreaAlone(drawn)).toBe(true);
  });

  it('keeps the color a selection loses along its edge, a whole number to 100', () => {
    expect(normalizeArea(area(RECT, { decontaminate: 140 }))).toMatchObject({
      decontaminate: 100,
    });
    expect(normalizeArea(area(RECT, { decontaminate: 0 }))).toEqual(area(RECT));
  });
});

describe('a refined selection moved', () => {
  const moved = (of: Area, by = { x: 1 / 6000 }) =>
    transformArea(normalizeArea(of) as Area, by, FRAME);

  it('keeps how far its edge is moved and how soft it is, over the shape moved', () => {
    const out = moved(
      area(RECT, {
        feather: 0.1,
        invert: true,
        decontaminate: 40,
        modify: [{ ...EDGE, move: -0.05 }],
      }),
    );
    expect(out).toEqual({
      parts: [
        {
          op: 'add',
          shape: {
            kind: 'rect',
            rect: { x: 0.25 + 1 / 6000, y: 0.25, width: 0.5, height: 0.5 },
          },
        },
      ],
      feather: 0.1,
      invert: true,
      decontaminate: 40,
      modify: [{ ...EDGE, move: -0.05 }],
    });
  });

  it('what was found again goes along as it was found; the rest begins anew', () => {
    const edge = { ...EDGE, radius: 1, contrast: 20, move: 0.1, upTo: 'photo' };
    const start = area(
      { kind: 'sky', upTo: 'photo' },
      { feather: 0.2, modify: [edge] },
    );
    const out = moved(start);
    expect(out).toMatchObject({
      feather: 0.2,
      modify: [{ ...EDGE, move: 0.1 }],
    });
    const [{ shape }] = out?.parts ?? [];
    if (shape?.kind !== 'moved') throw new Error(shape?.kind);
    expect(shape.area).toEqual(
      area({ kind: 'sky', upTo: 'photo' }, { modify: [{ ...edge, move: 0 }] }),
    );
    // Moved again, one map after the other: the values stay outside.
    const again = moved(out as Area);
    const [{ shape: twice }] = again?.parts ?? [];
    if (twice?.kind !== 'moved') throw new Error(twice?.kind);
    expect(twice.area).toEqual(shape.area);
    expect(twice.matrix[4]).toBeCloseTo(2 / 6000, 9);
    expect(again?.modify).toEqual([{ ...EDGE, move: 0.1 }]);
  });

  it('an edge in a box alone is part of the shape', () => {
    const within = { x: 0, y: 0, width: 0.5, height: 0.5 };
    const out = moved(area(RECT, { modify: [{ ...EDGE, move: 1, within }] }));
    expect(out?.modify).toBeUndefined();
    expect(out?.parts[0].shape.kind).toBe('moved');
  });
});

describe('the edge looked round by itself', () => {
  const pixels = (of: Area) => {
    const { radius, specks } = autoEdge(of, FRAME);
    return [(radius * 4000) / 100, (specks * 4000) / 100].map(
      (n) => Math.round(n * 100) / 100,
    );
  };

  it('is two of the cells a model answers in', () => {
    expect(pixels(area({ kind: 'sky' }))).toEqual([37.5, 35.63]);
    expect(pixels(area({ kind: 'subject' }))).toEqual([11.72, 11.13]);
    expect(
      pixels(area({ kind: 'people', person: null, parts: ['person'] })),
    ).toEqual([46.88, 44.53]);
    // A thing looked at from near has smaller cells.
    const near = { x: 0.4, y: 0.4, width: 0.1, height: 0.15 };
    const [close] = pixels(area({ kind: 'object', rect: near }));
    const [far] = pixels(
      area({ kind: 'object', rect: near, at: { x: 0.45, y: 0.45 } }),
    );
    expect(far).toBe(46.88);
    expect(close).toBeLessThan(far / 4);
  });

  it('is a hair for what is drawn or picked by color, whose small pieces stay', () => {
    expect(pixels(area(RECT))).toEqual([20, 0]);
    const both = normalizeArea({
      ...area({ kind: 'sky' }),
      parts: [
        { op: 'add', shape: { kind: 'area', area: area({ kind: 'sky' }) } },
        { op: 'add', shape: RECT },
      ],
    }) as Area;
    expect(pixels(both)).toEqual([37.5, 0]);
  });

  it('grows with a selection made larger', () => {
    const large = transformArea(
      area({ kind: 'sky' }),
      { scaleX: 200, scaleY: 200 },
      FRAME,
    );
    expect(pixels(large as Area)[0]).toBeCloseTo(75, 1);
  });
});
