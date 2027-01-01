import { describe, expect, it } from 'vitest';

import { counted } from '../src/counted';

const read = (text: string) => counted(text, 200);

describe('a number typed', () => {
  it.each([
    ['120', 120],
    [' -20.5 ', -20.5],
    ['.5', 0.5],
    ['1,5', 1.5],
    ['1,200', 1200],
    ['12,345,678.5', 12345678.5],
  ])('is itself: %s', (text, want) => {
    expect(read(text)).toBe(want);
  });

  it.each([
    ['+20', 220],
    ['*2', 400],
    ['/4', 50],
    ['×1.5', 300],
    ['÷8', 25],
    ['50%', 100],
  ])('goes on from the one that was there: %s', (text, want) => {
    expect(read(text)).toBe(want);
  });

  it.each([
    ['120+30', 150],
    ['200 - 45', 155],
    ['100×1.5', 150],
    ['100 x 3', 300],
    ['1200/2', 600],
    ['2+2+2', 6],
    ['2+3*4', 14],
    ['(2+3)*4', 20],
    ['2*(3+(4-1))', 12],
    ['-5+12', 7],
    ['10 - -5', 15],
    ['10/4/5', 0.5],
    ['10−3', 7],
    ['0.1+0.2', 0.3],
    ['200 + 10%', 220],
    ['200 − 25%', 150],
    ['80 * 50%', 40],
  ])('is a sum: %s', (text, want) => {
    expect(read(text)).toBe(want);
  });

  it.each(['', ' ', 'abc', '1/0', '1+', '(2', '2)', '2 3', '2(3)', '*', '5km'])(
    'is none, and nothing changes: “%s”',
    (text) => {
      expect(read(text)).toBeNull();
    },
  );

  it('may have units, each of its own, where the field knows them', () => {
    const mm = (value: number, unit: string) =>
      unit === 'mm' ? value : unit === 'in' ? value * 25.4 : null;
    expect(counted('2in', 0, mm)).toBe(50.8);
    expect(counted('2in + 5mm', 0, mm)).toBe(55.8);
    expect(counted('(1in - 5.4) / 2', 0, mm)).toBe(10);
    expect(counted('3 furlongs', 0, mm)).toBeNull();
    // A share of its own (a length, of the picture’s side) before one of what was there.
    expect(counted('50%', 10, (value) => value * 8)).toBe(400);
  });
});
