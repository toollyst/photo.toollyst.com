import { describe, expect, it } from 'vitest';

import { isVectorArea, normalizeArea } from '../../src/core/area';
import { selectColor } from '../../src/render/select-color';

/** A width × height picture, each pixel's color from `at(x, y)`. */
function picture(
  width: number,
  height: number,
  at: (x: number, y: number) => [number, number, number],
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set([...at(x, y), 255], (y * width + x) * 4);
    }
  }
  return data;
}

/** The chosen pixels as rows of # and . */
const rows = (mask: Uint8ClampedArray, width: number) => {
  const out: string[] = [];
  for (let i = 0; i < mask.length / 4; i += width) {
    let row = '';
    for (let x = 0; x < width; x++) row += mask[(i + x) * 4 + 3] ? '#' : '.';
    out.push(row);
  }
  return out;
};

const RED: [number, number, number] = [250, 10, 10];
const BLUE: [number, number, number] = [10, 10, 250];

describe('the magic wand', () => {
  // Red on the left and right, a blue wall between them.
  const data = picture(5, 2, (x) => (x === 2 ? BLUE : RED));

  it('takes only the pixels joined to the one picked', () => {
    expect(rows(selectColor(data, 5, 2, 0, 0, 32, true), 5)).toEqual([
      '##...',
      '##...',
    ]);
  });

  it('takes every pixel like it when not contiguous', () => {
    expect(rows(selectColor(data, 5, 2, 0, 0, 32, false), 5)).toEqual([
      '##.##',
      '##.##',
    ]);
  });

  it('reaches as far as the tolerance', () => {
    const shades = picture(4, 1, (x) => [100 + x * 20, 0, 0]);
    expect(rows(selectColor(shades, 4, 1, 0, 0, 20, true), 4)).toEqual([
      '##..',
    ]);
    expect(rows(selectColor(shades, 4, 1, 0, 0, 255, true), 4)).toEqual([
      '####',
    ]);
  });
});

describe('the area model', () => {
  it('keeps what is valid and drops the rest', () => {
    const area = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'rect', rect: { x: -1, y: 0, width: 2, height: 0.5 } },
        },
        {
          op: 'nope',
          shape: {
            kind: 'ellipse',
            rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
          },
        },
        {
          op: 'subtract',
          shape: {
            kind: 'lasso',
            path: [
              {
                closed: false,
                points: [
                  { x: 0, y: 0 },
                  { x: 1, y: 0 },
                ],
              },
            ],
          },
        },
        { op: 'subtract', shape: { kind: 'unknown' } },
      ],
      feather: 99,
      invert: 'yes',
    });
    expect(area).toEqual({
      parts: [
        {
          op: 'add',
          shape: { kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 0.5 } },
        },
        {
          op: 'add',
          shape: {
            kind: 'ellipse',
            rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
          },
        },
      ],
      feather: 50,
      invert: false,
    });
    expect(normalizeArea({ parts: [] })).toBeNull();
  });

  it('says whether it is all outlines', () => {
    const rect = {
      op: 'add',
      shape: { kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 } },
    };
    const outlines = normalizeArea({ parts: [rect] });
    const subject = normalizeArea({
      parts: [rect, { op: 'add', shape: { kind: 'subject' } }],
    });
    const soft = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'area', area: { parts: [rect], feather: 5 } },
        },
      ],
    });
    expect(outlines && isVectorArea(outlines)).toBe(true);
    expect(subject && isVectorArea(subject)).toBe(false);
    expect(soft && isVectorArea(soft)).toBe(false);
  });
});
