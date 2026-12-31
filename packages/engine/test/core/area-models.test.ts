import { describe, expect, it } from 'vitest';

import {
  type Area,
  type AreaShape,
  areaModelItems,
  areaUsesModel,
} from '../../src/core/area/area';
import { modelItem } from '../../src/models';

const of = (...shapes: AreaShape[]): Area => ({
  parts: shapes.map((shape) => ({ op: 'add', shape })),
  feather: 0,
  invert: false,
});

describe('the models an area is found by', () => {
  it('names each once, those inside other selections too', () => {
    expect(areaModelItems(of({ kind: 'subject' }))).toEqual(['cutout']);
    expect(areaModelItems(of({ kind: 'sky' }))).toEqual(['sky']);
    expect(
      areaModelItems(of({ kind: 'people', person: null, parts: ['hair'] })),
    ).toEqual(['people', 'faces']);
    expect(
      areaModelItems(
        of({ kind: 'object', rect: { x: 0, y: 0, width: 1, height: 1 } }),
      ),
    ).toEqual(['objects']);
    expect(
      areaModelItems(of({ kind: 'depth', near: 0, far: 50, feather: 0 })),
    ).toEqual(['depth']);
    const inside = of(
      { kind: 'area', area: of({ kind: 'sky' }) },
      { kind: 'moved', area: of({ kind: 'sky' }), matrix: [1, 0, 0, 1, 0, 0] },
      {
        kind: 'calc',
        source: of({ kind: 'subject' }),
        onto: of({ kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 } }),
        blend: 'multiply',
        opacity: 100,
      },
    );
    expect(areaModelItems(inside)).toEqual(['sky', 'cutout']);
    expect(areaUsesModel(inside)).toBe(true);
  });

  it('names none for what is drawn or told by color', () => {
    const drawn = of(
      { kind: 'ellipse', rect: { x: 0, y: 0, width: 1, height: 1 } },
      { kind: 'color', x: 0, y: 0, tolerance: 32, contiguous: true },
    );
    expect(areaModelItems(drawn)).toEqual([]);
    expect(areaUsesModel(drawn)).toBe(false);
    expect(areaModelItems(null)).toEqual([]);
  });

  it('names items the catalog has', () => {
    for (const shape of [
      { kind: 'subject' },
      { kind: 'sky' },
      { kind: 'people', person: null, parts: ['person'] },
      { kind: 'object', rect: { x: 0, y: 0, width: 1, height: 1 } },
      { kind: 'depth', near: 0, far: 1, feather: 0 },
    ] as AreaShape[]) {
      for (const item of areaModelItems(of(shape))) {
        expect(modelItem(item)).not.toBeNull();
      }
    }
  });
});
