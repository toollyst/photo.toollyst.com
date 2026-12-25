import { describe, expect, it } from 'vitest';
import { fitted, Shrunk } from '../../src/filters/shrunk';

describe('a field averaged down to a smaller copy', () => {
  it('is each cell’s average, the same in bands as at once', () => {
    const whole = { width: 7, height: 6 };
    const values = Float32Array.from({ length: 42 }, (_, i) => (i * 13) % 17);
    const at = (x: number, y: number) => values[y * 7 + x];
    const once = new Shrunk(whole, { width: 2, height: 3 });
    once.add(values, 0, 0, 6);
    const averages = once.done();
    // The first cell: columns 0–3 of 7, rows 0–1 of 6.
    let sum = 0;
    for (const y of [0, 1]) for (let x = 0; x < 4; x++) sum += at(x, y);
    expect(averages[0]).toBeCloseTo(sum / 8, 5);
    const bands = new Shrunk(whole, { width: 2, height: 3 });
    // Rows 0–3 with one more under them, then 4–5 with one more over them.
    bands.add(values.slice(0, 35), 0, 0, 4);
    bands.add(values.slice(21), 3, 1, 3);
    expect([...bands.done()]).toEqual([...averages]);
  });

  it('is read at a size a pixel off', () => {
    const field = Float32Array.from([1, 2, 3, 4, 5, 6]);
    const of = { width: 3, height: 2 };
    expect(fitted(field, of, of)).toBe(field);
    expect([...fitted(field, of, { width: 3, height: 1 })]).toEqual([1, 2, 3]);
    expect(fitted(field, of, { width: 4, height: 2 })).toHaveLength(8);
  });
});
