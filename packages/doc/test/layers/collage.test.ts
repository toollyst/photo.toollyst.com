import { describe, expect, it } from 'vitest';

import {
  COLLAGE_LAYOUTS,
  collagePages,
  collageRoom,
  DEFAULT_COLLAGE,
  normalizeCollage,
  type PrintPhoto,
} from '../../src';

const SHAPES = [
  [3000, 2000],
  [2000, 3000],
  [1600, 1600],
  [4000, 1500],
  [3000, 2000],
  [1200, 1800],
  [3000, 2000],
];
const photos = (count: number): PrintPhoto[] =>
  Array.from({ length: count }, (_, k) => {
    const [width, height] = SHAPES[k % SHAPES.length];
    return {
      id: `p${k}`,
      size: { width, height },
      facts: { name: `p${k}`, width, height, today: '' },
    };
  });

describe('a collage', () => {
  it('takes every photo once, in order, in any layout', () => {
    for (const layout of COLLAGE_LAYOUTS) {
      for (const count of [1, 2, 5, 11]) {
        const pages = collagePages(normalizeCollage({ layout }), photos(count));
        expect(
          pages.flatMap(({ slots }) => slots.map(({ photo }) => photo)),
          `${layout} of ${count}`,
        ).toEqual(Array.from({ length: count }, (_, k) => k));
        const room = collageRoom(layout);
        expect(pages).toHaveLength(room ? Math.ceil(count / room) : 1);
        for (const page of pages) {
          for (const slot of page.slots) {
            expect(slot.x).toBeGreaterThanOrEqual(0);
            expect(slot.y).toBeGreaterThanOrEqual(0);
            expect(slot.x + slot.width).toBeLessThanOrEqual(page.width);
            expect(slot.y + slot.height).toBeLessThanOrEqual(page.height);
          }
        }
      }
    }
  });

  it('with all of them, keeps each photo whole and ends every row together', () => {
    const settings = normalizeCollage({ layout: 'all', gap: 1, margin: 2 });
    const [page] = collagePages(settings, photos(11));
    const right = page.width - page.width * 0.02;
    const rows = new Map<number, number>();
    for (const { photo, x, y, width, height } of page.slots) {
      const [w, h] = SHAPES[photo % SHAPES.length];
      // A pixel either way: boxes are whole.
      expect(Math.abs(width - (height * w) / h)).toBeLessThan(w / h + 1.5);
      rows.set(y, Math.max(rows.get(y) ?? 0, x + width));
    }
    expect(rows.size).toBeGreaterThan(1);
    for (const end of rows.values()) {
      expect(Math.abs(end - right)).toBeLessThanOrEqual(1);
    }
    // As near the shape asked as rows can be.
    expect(page.width / page.height).toBeGreaterThan(0.7);
    expect(page.width / page.height).toBeLessThan(1.4);
    const [wide] = collagePages({ ...settings, shape: '16:9' }, photos(11));
    expect(wide.width / wide.height).toBeGreaterThan(page.width / page.height);
  });

  it('is laid out the same on a screen as in the file', () => {
    for (const layout of COLLAGE_LAYOUTS) {
      const settings = normalizeCollage({ layout, width: 6000 });
      const [file] = collagePages(settings, photos(9));
      const [screen] = collagePages(settings, photos(9), 900);
      expect(Math.max(screen.width, screen.height)).toBeLessThanOrEqual(900);
      for (const [k, slot] of screen.slots.entries()) {
        const same = file.slots[k];
        expect(same.photo).toBe(slot.photo);
        expect(
          Math.abs(same.x / file.width - slot.x / screen.width),
        ).toBeLessThan(0.003);
        expect(
          Math.abs(same.y / file.height - slot.y / screen.height),
        ).toBeLessThan(0.003);
      }
    }
  });

  it('says when nothing is left for the photos, and keeps values in range', () => {
    expect(() =>
      collagePages({ ...DEFAULT_COLLAGE, layout: 'row-3', gap: 60 }, photos(3)),
    ).toThrow('no room');
    expect(normalizeCollage({ gap: 99, radius: -1, shape: '9:1' })).toEqual({
      ...DEFAULT_COLLAGE,
      gap: 10,
      radius: 0,
    });
  });
});
