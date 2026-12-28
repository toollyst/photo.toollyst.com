import { describe, expect, it } from 'vitest';

import { duplicateFinder } from '../../src/widgets/import-photos/lib/duplicates';

const kept = [
  {
    kind: 'file' as const,
    ref: null,
    name: 'IMG_0412.jpg',
    type: 'image/jpeg',
    size: 2048,
    modified: 1000,
  },
  { kind: 'canvas' as const, background: '#ffffff' },
];

const file = (name: string, size: number, lastModified: number) => ({
  name,
  size,
  lastModified,
});

describe('duplicateFinder', () => {
  it('knows a file a work has: its name, size and time', () => {
    const { has } = duplicateFinder(kept);
    expect(has(file('IMG_0412.jpg', 2048, 1000))).toBe(true);
    // Changed since, or another file by that name.
    expect(has(file('IMG_0412.jpg', 2048, 2000))).toBe(false);
    expect(has(file('IMG_0413.jpg', 2048, 1000))).toBe(false);
  });

  it('knows a second file the same as one that just came in', () => {
    const { has, add } = duplicateFinder([]);
    const one = file('IMG_0001.jpg', 10, 0);
    expect(has(one)).toBe(false);
    add(one);
    expect(has(file('IMG_0001.jpg', 10, 0))).toBe(true);
  });
});
