import { describe, expect, it } from 'vitest';

import {
  type Area,
  type AreaShape,
  areaAssets,
  areaModelItems,
  areaName,
  isFindable,
  normalizeArea,
} from '../../src/core/area/area';
import { normalizeStroke } from '../../src/core/path/stroke';
import { layerSchema } from '../../src/layers/define';
import { inpaint } from '../../src/layers/inpaint/spec';
import { MASK_PROPS, maskSaid } from '../../src/layers/mask';
import { normalizeProps } from '../../src/schema';

/* What a mask's area says beyond the shapes that draw it. */

const area = (...shapes: AreaShape[]): Area => ({
  parts: shapes.map((shape) => ({ op: 'add', shape })),
  feather: 0,
  invert: false,
});

const outside = (shape: AreaShape): AreaShape => ({
  kind: 'area',
  area: { ...area(shape), invert: true },
});

describe('an area read back', () => {
  it('keeps what was looked for where pixels are, a part switched off, and where it starts', () => {
    const kept: Area = {
      parts: [
        {
          op: 'subtract',
          shape: {
            kind: 'pixels',
            asset: 'sky',
            found: { kind: 'sky' },
            stays: true,
          },
          off: true,
        },
        {
          op: 'add',
          shape: {
            kind: 'paint',
            strokes: [{ erase: true, size: 3, points: [0.5, 0.5], cover: 50 }],
            over: true,
          },
        },
        {
          op: 'add',
          shape: {
            kind: 'area',
            area: area({ kind: 'pixels', asset: 'one' }),
            drawn: { of: 'name', shape: { kind: 'pixels', asset: 'two' } },
            bare: true,
          },
        },
      ],
      shown: true,
      feather: 0,
      invert: false,
    };
    expect(normalizeArea(kept)).toEqual(kept);
    // All it keeps is kept with a work: the pixels it came to as well.
    expect(areaAssets(kept)).toEqual(['sky', 'one', 'two']);
    // Nothing is looked for: a question isn't asked by being kept.
    expect(areaModelItems(kept)).toEqual([]);
  });

  it('is all of the picture with no part, when that is where it starts', () => {
    expect(normalizeArea({ parts: [], shown: true })).toEqual({
      parts: [],
      shown: true,
      feather: 0,
      invert: false,
    });
    expect(normalizeArea({ parts: [] })).toBeNull();
  });

  it('keeps only what can be asked for as what was looked for', () => {
    expect(isFindable({ kind: 'subject' })).toBe(true);
    expect(isFindable(outside({ kind: 'subject' }))).toBe(true);
    expect(isFindable({ kind: 'pixels', asset: 'x' })).toBe(false);
    expect(isFindable(outside(outside({ kind: 'subject' })))).toBe(false);
    expect(
      normalizeArea(
        area({
          kind: 'pixels',
          asset: 'x',
          found: { kind: 'layer', id: 'y' },
        }),
      )?.parts[0].shape,
    ).toEqual({ kind: 'pixels', asset: 'x' });
  });

  it('has another name once anything of it is another', () => {
    const one = area({ kind: 'pixels', asset: 'x' });
    expect(areaName(one)).toBe(areaName(structuredClone(one)));
    expect(areaName(one)).not.toBe(areaName({ ...one, feather: 1 }));
  });
});

describe('a stroke of a mask', () => {
  const stroke = { erase: false, size: 3, points: [0.5, 0.5] };

  it('says how much it takes only when that isn’t all, and leaves what older strokes said be', () => {
    expect(normalizeStroke({ ...stroke, cover: 100 })).toEqual(stroke);
    expect(normalizeStroke({ ...stroke, cover: 50 })).toEqual({
      ...stroke,
      cover: 50,
    });
    // An older one's brush had an opacity no mask went by: it is no cover.
    expect(
      normalizeStroke({ ...stroke, brush: { opacity: 40 } }),
    ).not.toHaveProperty('cover');
  });
});

describe('what a fill is kept by', () => {
  /** The mask's props as they were before a mask could be switched off, or stay as its layer moves. */
  const before = Object.keys(MASK_PROPS).filter(
    (key) => key !== 'maskOff' && key !== 'maskStays',
  );

  it('is what it was before masks had more to say, while they don’t say it', () => {
    const props = normalizeProps(layerSchema(inpaint), {
      mask: 'brush',
      maskStrokes: [{ erase: false, size: 3, points: [0.5, 0.5] }],
    });
    expect(Object.keys(maskSaid(props)).sort()).toEqual(before.sort());
    expect(
      Object.keys(maskSaid({ ...props, maskOff: true })).includes('maskOff'),
    ).toBe(true);
  });
});
