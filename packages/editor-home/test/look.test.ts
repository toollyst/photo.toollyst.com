import { describe, expect, it } from 'vitest';

import { lookPlaces } from '../src/features/look/lib/arrange';
import {
  fitScale,
  held,
  placed,
  stepped as steppedScale,
  zoomedAt,
} from '../src/features/look/lib/view';
import {
  aheadOf,
  besideNext,
  type LookSet,
  lookAt,
  moved,
  stepped,
  TOGETHER,
  toggled,
  without,
} from '../src/shared/lib/look-set';

const ids = Array.from({ length: 30 }, (_, i) => `p${i}`);
const set = (shown: string[], at = shown[0]): LookSet => ({
  ids,
  shown,
  at,
  way: 1,
});

describe('the photos looked at', () => {
  it('starts with the one gone to, or those picked together', () => {
    expect(lookAt(ids, [], 'p4')).toMatchObject({ shown: ['p4'], at: 'p4' });
    expect(lookAt(ids, [], null)).toMatchObject({ shown: ['p0'] });
    // In the order they show, whichever was picked first.
    expect(lookAt(ids, ['p9', 'p2'], 'p9')).toMatchObject({
      shown: ['p2', 'p9'],
      at: 'p9',
      ids,
    });
    expect(lookAt([], [], null)).toBeNull();
  });

  it('goes through many picked, one by one', () => {
    const many = ids.slice(5, 5 + TOGETHER + 1);
    expect(lookAt(ids, many, 'p6')).toMatchObject({
      ids: many,
      shown: ['p6'],
    });
    expect(lookAt(ids, many, 'p0')).toMatchObject({ shown: ['p5'] });
  });

  it('goes on, and stays at the end', () => {
    expect(stepped(set(['p4']), 1)).toMatchObject({ shown: ['p5'], at: 'p5' });
    expect(stepped(set(['p0']), -1)).toMatchObject({ shown: ['p0'] });
    expect(stepped(set(['p29']), 1).at).toBe('p29');
  });

  it('compares with the next ones: the one marks are for makes way', () => {
    const two = besideNext(set(['p4']));
    expect(two).toMatchObject({ shown: ['p4', 'p5'], at: 'p5' });
    // The candidate changes, the first stays.
    expect(stepped(two, 1)).toMatchObject({ shown: ['p4', 'p6'], at: 'p6' });
    // The new one is better: go to the old one, and it makes way.
    const other = moved(stepped(two, 1), -1);
    expect(stepped(other, 1)).toMatchObject({ shown: ['p5', 'p6'] });
    expect(besideNext(two).shown).toEqual(['p4', 'p5', 'p6']);
    // Nothing after it: the one before.
    expect(besideNext(set(['p29'])).shown).toEqual(['p28', 'p29']);
  });

  it('takes photos out, never the last', () => {
    const three = set(['p1', 'p2', 'p3'], 'p2');
    expect(toggled(three, 'p2')).toMatchObject({
      shown: ['p1', 'p3'],
      at: 'p3',
    });
    expect(toggled(set(['p1']), 'p1').shown).toEqual(['p1']);
    expect(toggled(three, 'p0')).toMatchObject({
      shown: ['p0', 'p1', 'p2', 'p3'],
      at: 'p0',
    });
  });

  it('knows what is a key away, the way the person goes first', () => {
    expect(aheadOf(set(['p4']), 3)).toEqual(['p5', 'p3', 'p6', 'p7']);
    expect(aheadOf({ ...set(['p4']), way: -1 }, 2)).toEqual(['p3', 'p5', 'p2']);
    expect(aheadOf(set(['p4', 'p5'], 'p5'), 1)).toEqual(['p6', 'p3']);
  });

  it('goes on without photos that are gone', () => {
    const gone =
      (...of: string[]) =>
      (id: string) =>
        !of.includes(id);
    expect(without(set(['p4']), gone('p4'))).toMatchObject({ shown: ['p5'] });
    expect(without(set(['p29']), gone('p29'))).toMatchObject({ at: 'p28' });
    expect(without(set(['p4', 'p5'], 'p5'), gone('p5'))).toMatchObject({
      shown: ['p4'],
      at: 'p4',
    });
    expect(without(set(['p4']), () => false)).toBeNull();
  });
});

describe('their places', () => {
  const room = { width: 1200, height: 700 };
  /** How large a photo is in its place. */
  const area = (aspect: number, box: { width: number; height: number }) => {
    const width = Math.min(box.width, box.height * aspect);
    return width * (width / aspect);
  };

  it('gives one photo all the room', () => {
    expect(lookPlaces([1.5], room, 12)).toEqual([
      { left: 0, top: 0, width: 1200, height: 700 },
    ]);
  });

  it('keeps every photo inside, none over another, whatever their shapes', () => {
    const shapes = [1.5, 0.667, 1, 3.4, 0.5, 1.78];
    for (let count = 2; count <= 16; count++) {
      const aspects = Array.from({ length: count }, (_, i) => shapes[i % 6]);
      const boxes = lookPlaces(aspects, room, 12);
      expect(boxes).toHaveLength(count);
      for (const [i, a] of boxes.entries()) {
        expect(a.left).toBeGreaterThanOrEqual(0);
        expect(a.left + a.width).toBeLessThanOrEqual(1200.01);
        expect(a.top + a.height).toBeLessThanOrEqual(700.01);
        for (const b of boxes.slice(i + 1)) {
          const apart =
            a.left + a.width <= b.left + 0.01 ||
            b.left + b.width <= a.left + 0.01 ||
            a.top + a.height <= b.top + 0.01 ||
            b.top + b.height <= a.top + 0.01;
          expect(apart).toBe(true);
        }
      }
    }
  });

  it('puts them the way they are largest', () => {
    // Two wide ones in a wide room: beside each other. Two in a tall one: over each other.
    const beside = lookPlaces([1.5, 1.5], room, 12);
    expect(beside[0].top).toBe(beside[1].top);
    const over = lookPlaces([1.5, 1.5], { width: 700, height: 1200 }, 12);
    expect(over[0].left).toBe(over[1].left);
    // Never smaller than half of what one row or one column would give.
    const five = lookPlaces([1.5, 1.5, 1.5, 1.5, 1.5], room, 12);
    const row = { width: (1200 - 48) / 5, height: 700 };
    expect(area(1.5, five[0])).toBeGreaterThan(area(1.5, row) * 2);
  });

  it('shares a row by how wide each is', () => {
    const [wide, tall] = lookPlaces([1.5, 0.75], room, 12);
    expect(wide.width / tall.width).toBeCloseTo(2);
  });
});

describe('how closely they are looked at', () => {
  const photo = { width: 6000, height: 4000 };
  const place = { width: 900, height: 700 };

  it('shows a whole photo in the middle', () => {
    const now = placed(photo, place, 2, null);
    expect(now.scale).toBeCloseTo(fitScale(photo, place, 2));
    expect(now).toMatchObject({ left: 0, width: 900, height: 600, top: 50 });
    expect(now.seen).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('puts one pixel of the photo on one of the screen at 100 %', () => {
    for (const ratio of [1, 1.5, 2]) {
      const now = placed(photo, place, ratio, { scale: 1, x: 0.37, y: 0.61 });
      expect(now.width * ratio).toBeCloseTo(6000);
      expect((now.left * ratio) % 1).toBeCloseTo(0);
      expect(now.seen.width * 6000).toBeCloseTo(900 * ratio);
    }
  });

  it('keeps what is under the pointer there', () => {
    const now = placed(photo, place, 1, null);
    const at = { x: 300, y: 200 };
    const zoom = zoomedAt(at, 1, now, photo, place, 1);
    const then = placed(photo, place, 1, zoom);
    expect((at.x - then.left) / then.width).toBeCloseTo(
      (at.x - now.left) / now.width,
      3,
    );
  });

  it('stops at the edges, a photo moved on its own too', () => {
    const zoom = held({ scale: 1, x: 2, y: -1 }, photo, place, 1);
    expect(placed(photo, place, 1, zoom).seen.x).toBeCloseTo(1 - 900 / 6000);
    expect(zoom.y).toBeCloseTo(350 / 4000);
    const off = { x: 0.1, y: 0 };
    const own = held({ scale: 1, x: 0.99, y: 0.5 }, photo, place, 1, off);
    expect(own.x + off.x).toBeCloseTo(1 - 450 / 6000);
  });

  it('steps by the levels there are, back to the whole photo', () => {
    expect(steppedScale(0.15, true, 0.15)).toBe(0.25);
    expect(steppedScale(0.5, true, 0.15)).toBe(1);
    expect(steppedScale(1, false, 0.3)).toBe(0.5);
    expect(steppedScale(0.5, false, 0.3)).toBeNull();
  });
});
