import { describe, expect, it } from 'vitest';

import { type PsdFile, psdInOwnColors } from '../../src';

/*
 * A Photoshop file's layers with the colors the engine reads in the place
 * of the library's: pixels by the file's order of records, named colors
 * wherever they are.
 */

const pixels = (value: number) => ({
  width: 1,
  height: 1,
  data: Uint8ClampedArray.of(value, value, value, 255),
});

/** As the library gives a file: bottom up, a group holding its layers. */
const file = {
  width: 4,
  height: 4,
  children: [
    { name: 'bottom', imageData: pixels(1) },
    {
      name: 'group',
      children: [{ name: 'in it', imageData: pixels(2) }],
    },
    {
      name: 'top',
      imageData: pixels(3),
      effects: {
        solidFill: [{ enabled: true, color: { c: 255, m: 0, y: 0, k: 0 } }],
        dropShadow: [{ color: { k: 255 } }],
      },
      vectorFill: { type: 'color', color: { r: 255, g: 0, b: 51 } },
      adjustment: {
        type: 'selective color',
        reds: { c: 10, m: 20, y: 30, k: 40 },
      },
    },
  ],
} as unknown as PsdFile;

describe('a Photoshop file in its own colors', () => {
  it('puts each record’s pixels on its layer, past the groups’ marks', () => {
    const records = [pixels(11), null, pixels(12), null, pixels(13)];
    const [bottom, group, top] =
      psdInOwnColors(file, records, null).children ?? [];
    expect(bottom.imageData?.data[0]).toBe(11);
    expect(bottom.imageData?.done).toBe(true);
    expect(group.children?.[0].imageData?.data[0]).toBe(12);
    expect(top.imageData?.data[0]).toBe(13);
  });

  it('keeps the library’s when the records are not as many', () => {
    const { children } = psdInOwnColors(file, [pixels(11)], null);
    expect(children?.[0].imageData?.data[0]).toBe(1);
  });

  it('reads every named color, and leaves ink amounts that are no color', () => {
    const asked: (readonly number[])[] = [];
    const read = (values: readonly number[]) => {
      asked.push(values);
      return [0, 0.2, 1];
    };
    const top = psdInOwnColors(file, [], read).children?.[2] as never as {
      effects: { solidFill: { color: unknown }[] };
      vectorFill: { color: unknown };
      adjustment: { reds: unknown };
    };
    expect(asked).toEqual([[1, 0, 0, 0], [0], [1, 0, 0.2]]);
    expect(top.effects.solidFill[0].color).toEqual({ r: 0, g: 51, b: 255 });
    expect(top.vectorFill.color).toEqual({ r: 0, g: 51, b: 255 });
    expect(top.adjustment.reds).toEqual({ c: 10, m: 20, y: 30, k: 40 });
  });
});

describe('a gradient in a file whose numbers are not sRGB’s', () => {
  const encoded = (light: number) =>
    light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055;
  const gradient = (interpolationMethod: string, smoothness = 0) =>
    ({
      width: 4,
      height: 4,
      children: [
        {
          name: 'fill',
          vectorFill: {
            type: 'solid',
            smoothness,
            interpolationMethod,
            colorStops: [
              { color: { r: 0, g: 0, b: 0 }, location: 0, midpoint: 0.5 },
              { color: { r: 255, g: 0, b: 0 }, location: 1, midpoint: 0.5 },
            ],
          },
        },
      ],
    }) as unknown as PsdFile;
  const stopsOf = (file: PsdFile, read: (v: readonly number[]) => number[]) => {
    const fill = psdInOwnColors(file, [], read).children?.[0].vectorFill;
    return (fill && 'colorStops' in fill && fill.colorStops) || [];
  };

  it('is mixed by the file’s numbers, and shown in ours', () => {
    const stops = stopsOf(gradient('classic'), (v) => v.map(encoded));
    expect(stops).toHaveLength(17);
    const half = stops.find(({ location }) => location === 0.5);
    // Half the light of red, not half its number.
    const { r } = (half?.color ?? {}) as { r?: number };
    expect(r).toBeCloseTo(187.5, 0);
  });

  it('keeps its two colors where the numbers are nearly ours, or are not what mixes', () => {
    const same = (v: readonly number[]) => [...v];
    expect(stopsOf(gradient('classic', 1), same)).toHaveLength(2);
    const light = (v: readonly number[]) => v.map(encoded);
    expect(stopsOf(gradient('perceptual'), light)).toHaveLength(2);
  });
});
