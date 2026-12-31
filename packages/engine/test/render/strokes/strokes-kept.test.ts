import { describe, expect, it } from 'vitest';

import {
  partsIn,
  type StrokeDone,
  type StrokePart,
  StrokesKept,
} from '../../../src/render/strokes/strokes-kept';

/*
 * What a stroke painted is used again only on just what it was painted on:
 * the same parts, in the same order, where it read.
 */

const part = (x: number, width = 10): StrokePart => ({
  box: { x, y: 0, width, height: 10 },
  canvas: { width },
});

const done = (
  reads: [x: number, width: number][],
  saw: StrokePart[],
  made: StrokePart[],
  instead: [StrokePart, StrokePart][] = [],
): StrokeDone<StrokePart> => ({
  reads: reads.map(([x, width]) => ({ x, y: 0, width, height: 10 })),
  saw,
  made,
  instead: new Map(instead),
});

describe('StrokesKept', () => {
  it('gives what a stroke did where all it read is the same, whatever is elsewhere', () => {
    const kept = new StrokesKept();
    const [a, b, far] = [part(0), part(20), part(500)];
    const one = done([[5, 10]], [a], [b]);
    kept.keep('one', one);
    expect(kept.find('one', [a])).toBe(one);
    expect(kept.find('one', [a, far])).toBe(one);
    expect(kept.find('two', [a])).toBe(null);
  });

  it('gives nothing where something was painted, taken out or in another order since', () => {
    const kept = new StrokesKept();
    const [a, b, more] = [part(0), part(4), part(8)];
    kept.keep('one', done([[0, 30]], [a, b], [part(12)]));
    expect(kept.find('one', [a, b])).not.toBe(null);
    expect(kept.find('one', [a, b, more])).toBe(null);
    expect(kept.find('one', [a])).toBe(null);
    expect(kept.find('one', [b, a])).toBe(null);
    // The same place painted another way is another part.
    expect(kept.find('one', [part(0), b])).toBe(null);
  });

  it('keeps what a stroke did on each of the things it was painted on', () => {
    const kept = new StrokesKept();
    const [a, b] = [part(0), part(0)];
    const [onA, onB] = [
      done([[0, 10]], [a], [part(1)]),
      done([[0, 10]], [b], [], [[b, part(0)]]),
    ];
    kept.keep('one', onA);
    kept.keep('one', onB);
    expect(kept.find('one', [a])).toBe(onA);
    expect(kept.find('one', [b])).toBe(onB);
  });

  it('lets go of what was not used for so many strokes', () => {
    const kept = new StrokesKept(2);
    kept.keep('one', done([[0, 10]], [], [part(0)]));
    kept.keep('two', done([[0, 10]], [], [part(0)]));
    expect(kept.pixels).toBe(200);
    for (let i = 0; i < 2; i++) {
      kept.next();
      expect(kept.find('one', [])).not.toBe(null);
    }
    kept.next();
    expect(kept.find('two', [])).toBe(null);
    expect(kept.find('one', [])).not.toBe(null);
    expect(kept.pixels).toBe(100);
  });

  it('tells parts by whether they meet, not touch', () => {
    const [a, b] = [part(0), part(10)];
    expect(partsIn([a, b], [{ x: 0, y: 0, width: 10, height: 10 }])).toEqual([
      a,
    ]);
  });
});
