import { describe, expect, it } from 'vitest';

import { hexSaid, saidIn } from '../src/shared/lib/said-color';

const said = (
  notation: Parameters<typeof saidIn>[0],
  rgb: [number, number, number],
) =>
  saidIn(notation, { rgb })
    .map((pair) => pair.join(' ').trim())
    .join(', ');

describe('a color in numbers', () => {
  it('is said in each notation, whole numbers with their letters', () => {
    const red: [number, number, number] = [255, 0, 0];
    expect(said('rgb', [191.4, 0, 12.6])).toBe('R 191, G 0, B 13');
    expect(said('hsb', red)).toBe('H 0, S 100, B 100');
    expect(said('lab', red)).toBe('L 54, a 81, b 70');
    expect(said('hex', red)).toBe('#ff0000');
    expect(hexSaid({ rgb: red })).toBe('#ff0000');
  });

  it('never says −0', () => {
    expect(said('lab', [128, 128, 128])).toBe('L 54, a 0, b 0');
  });
});
