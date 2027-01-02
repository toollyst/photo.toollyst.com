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
