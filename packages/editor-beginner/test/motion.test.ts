import {
  applyAffine,
  invertAffine,
  type TimelineTrack,
  VIEW_TRACK,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  cornersOf,
  through,
  viewAffine,
} from '../src/features/motion/lib/pose';
import {
  clock,
  markStep,
  snapped,
  snappedBy,
} from '../src/features/motion/lib/snap';
import {
  type MotionRow,
  motionLanes,
} from '../src/features/motion/model/motion';

describe('times on the timeline', () => {
  it('stick to one near, by how near it is on the screen', () => {
    expect(snapped(2.04, [2, 5], 100, 30)).toBe(2);
    // 0.04 s is 40 px here: too far.
    expect(snapped(2.04, [2, 5], 1000, 30)).toBeCloseTo(61 / 30);
    expect(snapped(2.04, [], 100, 10)).toBe(2);
  });

  it('stick by whichever end is nearest', () => {
    // From 1–3, moved by 1.96: the end meets 5.
    expect(snappedBy(1.96, [1, 3], [0, 5], 100, 30)).toBe(2);
    expect(snappedBy(-0.97, [1, 3], [0, 5], 100, 30)).toBe(-1);
    expect(snappedBy(0.5, [1, 3], [0, 5], 100, 10)).toBe(0.5);
  });

  it('are said to a tenth of a second', () => {
    expect([0, 2.44, 9.96, 61.5].map(clock)).toEqual([
      '0:00.0',
      '0:02.4',
      '0:10.0',
      '1:01.5',
    ]);
  });

  it('are marked no nearer than their words are wide', () => {
    for (const scale of [0.5, 3, 40, 160, 900]) {
      expect(markStep(scale) * scale).toBeGreaterThanOrEqual(56);
    }
    expect(markStep(160)).toBe(0.5);
  });
});

describe('the lines of the timeline', () => {
  const row = (
    id: string,
    kind: 'video' | 'sound' | null,
    start: number,
    end: number,
    track: Partial<TimelineTrack> = {},
  ): MotionRow => ({
    id,
    name: id,
    start,
    end,
    track: { id, start, end, ...track },
    clip: kind ? ({ id, kind, start, end } as MotionRow['clip']) : undefined,
  });
  const lanes = (...rows: MotionRow[]) =>
    motionLanes(rows).map(({ rows: own }) => own.map(({ id }) => id));

  it('have videos that follow each other on one, in turn', () => {
    expect(
      lanes(
        row('view', null, 0, 9),
        row('c', 'video', 6, 9),
        row('b', 'video', 2, 6),
        row('a', 'video', 0, 2),
        row('words', null, 0, 9),
      ),
    ).toEqual([['view'], ['a', 'b', 'c'], ['words']]);
  });

  it('are apart for videos on at once, unless one fades into the other', () => {
    const over = (fade: Partial<TimelineTrack>) =>
      lanes(row('b', 'video', 2, 6, fade), row('a', 'video', 0, 3));
    expect(over({})).toEqual([['b'], ['a']]);
    expect(over({ fadeIn: 1 })).toEqual([['a', 'b']]);
    // Words between them in the layers: one is over them, one under.
    expect(
      lanes(
        row('b', 'video', 2, 4),
        row('words', null, 0, 4),
        row('a', 'video', 0, 2),
      ),
    ).toEqual([['b'], ['words'], ['a']]);
  });

  it('have sounds wherever there is room', () => {
    expect(
      lanes(
        row('song', 'sound', 0, 9),
        row('one', 'sound', 1, 2),
        row('two', 'sound', 3, 4),
      ),
    ).toEqual([['song'], ['one', 'two']]);
  });
});

describe('the view of a moment', () => {
  const size = { width: 1000, height: 500 };
  const view: TimelineTrack = {
    id: VIEW_TRACK,
    keys: {
      x: [{ t: 0, value: 0.1 }],
      scale: [{ t: 0, value: 200 }],
      rotation: [{ t: 0, value: 90 }],
    },
  };

  it('has what it looks at in its middle, as large and turned as it says', () => {
    const map = viewAffine(view, 1, 5, size);
    const [x, y] = applyAffine(map, 600, 250);
    expect([x, y].map(Math.round)).toEqual([500, 250]);
    // Ten to the right on the picture is twenty down through it.
    const [right, down] = applyAffine(map, 610, 250);
    expect([right - x, down - y].map(Math.round)).toEqual([0, 20]);
  });

  it('is gone back through to where a press is on the picture', () => {
    const map = viewAffine(view, 1, 5, size);
    const [corner] = cornersOf({ x: 0.2, y: 0.3, width: 0.1, height: 0.1 });
    const seen = through(corner, size, map);
    const back = through(seen, size, invertAffine(map));
    expect(back.x).toBeCloseTo(0.2);
    expect(back.y).toBeCloseTo(0.3);
    // Nothing on the way: where it is.
    expect(through(corner, size, null)).toEqual(corner);
  });
});
