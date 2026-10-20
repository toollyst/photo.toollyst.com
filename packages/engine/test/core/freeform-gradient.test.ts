import { describe, expect, test } from 'vitest';

import {
  freeformField,
  normalizeFreeformPoints,
} from '../../src/core/freeform-gradient';
import { fillOf } from '../../src/core/paint-geometry';

const at = (data: Uint8ClampedArray, width: number, x: number, y: number) => [
  ...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4),
];

describe('freeform gradients', () => {
  test('each point its own color where it sits, the colors meeting between', () => {
    const data = freeformField(
      [
        { x: 0, y: 0.5, color: '#ff0000', spread: 50 },
        { x: 1, y: 0.5, color: '#0000ff', spread: 50 },
      ],
      100,
      10,
    );
    const left = at(data, 100, 0, 5);
    const middle = at(data, 100, 50, 5);
    const right = at(data, 100, 99, 5);
    expect(left[0]).toBeGreaterThan(240);
    expect(right[2]).toBeGreaterThan(240);
    // Halfway: half each.
    expect(Math.abs(middle[0] - middle[2])).toBeLessThan(16);
    expect(middle[3]).toBe(255);
  });

  test('a wider spread reaches further; a clear point fades, not darkens', () => {
    const red = (spread: number) =>
      at(
        freeformField(
          [
            { x: 0, y: 0.5, color: '#ff0000', spread },
            { x: 1, y: 0.5, color: '#0000ff', spread: 20 },
          ],
          100,
          10,
        ),
        100,
        60,
        5,
      )[0];
    expect(red(90)).toBeGreaterThan(red(20) + 40);
    const faded = at(
      freeformField(
        [
          { x: 0, y: 0, color: '#ffffff', spread: 50 },
          { x: 1, y: 1, color: '#ffffff00', spread: 50 },
        ],
        20,
        20,
      ),
      20,
      10,
      10,
    );
    expect(faded.slice(0, 3)).toEqual([255, 255, 255]);
    expect(faded[3]).toBeLessThan(200);
  });

  test('kept points, and a fill with none yet', () => {
    expect(
      normalizeFreeformPoints([
        { x: 2, y: -1, color: '#00ff00' },
        { x: 0.5, color: '#000000' },
        'no',
      ]),
    ).toEqual([{ x: 1, y: 0, color: '#00ff00', spread: 50 }]);
    expect(
      fillOf(
        {
          fillStyle: 'freeform',
          fill: '#ff0000',
          fillEnd: '#0000ff',
          fillAngle: 0,
        },
        40,
        20,
      ),
    ).toMatchObject({
      type: 'freeform',
      width: 40,
      height: 20,
      points: [{ color: '#ff0000' }, { color: '#0000ff' }],
    });
  });
});
