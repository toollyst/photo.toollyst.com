import { describe, expect, it } from 'vitest';
import { blurPlan, CELL, type Cells, noCells } from '../../src/core/cells';
import { boxSizesFor } from '../../src/core/pixels/box-blur';

/*
 * Blurs worked out only where they are asked for (`core/cells.ts`) against
 * the same blurs of the whole picture: the same numbers there, reading
 * nothing that was not worked out.
 */

const pieceOf = (length: number, radius: number) =>
  Math.min(length, Math.max(256, radius * 4));

/** One box blur of whole numbers along rows or columns, its ends held, in the runs given (all of it without). */
function blurred(
  from: Float64Array,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
  runs?: readonly (readonly [number, number, number])[],
) {
  const [length, lines] = horizontal ? [width, height] : [height, width];
  const out = new Float64Array(from.length).fill(Number.NaN);
  const at = (line: number, k: number) =>
    horizontal ? line * width + k : k * width + line;
  const all = Array.from(
    { length: Math.ceil(lines / CELL) },
    (_, band) => [band * CELL, 0, length] as const,
  );
  let work = 0;
  for (const [first, start, end] of runs ?? all) {
    for (let line = first; line < Math.min(lines, first + CELL); line++) {
      for (let i = start; i < end; i++) {
        let sum = 0;
        for (let k = i - radius; k <= i + radius; k++) {
          sum += from[at(line, Math.min(length - 1, Math.max(0, k)))];
        }
        // Whole numbers still, so equal is equal.
        out[at(line, i)] = sum % 1000003;
        work++;
      }
    }
  }
  return { out, work };
}

function compared(
  width: number,
  height: number,
  radii: number[],
  asked: Cells,
) {
  const source = Float64Array.from(
    { length: width * height },
    (_, i) => (Math.imul(i + 1, 2654435761) >>> 0) % 997,
  );
  const plan = blurPlan(asked, width, height, radii, pieceOf);
  const cellOf = (i: number) =>
    Math.floor(Math.floor(i / width) / CELL) * asked.across +
    Math.floor((i % width) / CELL);
  let whole = source;
  // Past the cells it says it reads, the picture holds nothing.
  let part = source.map((v, i) =>
    plan.reads.asked[cellOf(i)] ? v : Number.NaN,
  );
  let work = 0;
  for (const { radius, horizontal, runs } of plan.blurs) {
    whole = blurred(whole, width, height, radius, horizontal).out;
    const next = blurred(part, width, height, radius, horizontal, runs);
    part = next.out;
    work += next.work;
  }
  let [checked, wrong] = [0, 0];
  for (let i = 0; i < part.length; i++) {
    if (!asked.asked[cellOf(i)]) continue;
    checked++;
    if (part[i] !== whole[i]) wrong++;
  }
  return {
    checked,
    wrong,
    share: work / (width * height * plan.blurs.length),
    longest: Math.max(
      ...plan.blurs.flatMap(({ runs }) =>
        runs.map(([, from, to]) => to - from),
      ),
    ),
  };
}

describe('blurs worked out only where they are asked for', () => {
  const [width, height] = [700, 450];
  const some = (...places: [number, number][]) => {
    const cells = noCells(width, height);
    for (const [x, y] of places) cells.asked[y * cells.across + x] = 1;
    return cells;
  };

  it('cuts a picture into cells, the last ones short', () => {
    const { across, down, asked } = noCells(700, 450);
    expect([across, down, asked.length]).toEqual([11, 8, 88]);
  });

  for (const [name, asked, sigma] of [
    ['a corner', some([0, 0]), 3],
    ['the last, short cell', some([10, 7]), 9],
    ['the middle', some([5, 3], [5, 4]), 14],
    ['far apart on one row', some([0, 2], [10, 2], [4, 6]), 5],
    ['a gap shorter than a window', some([2, 2], [4, 2]), 60],
  ] as const) {
    it(`gives the whole picture's numbers at ${name}`, () => {
      const radii = boxSizesFor(sigma).map((size) => (size - 1) / 2);
      const { checked, wrong, share } = compared(width, height, radii, asked);
      expect(checked).toBeGreaterThan(0);
      expect(wrong).toBe(0);
      expect(share).toBeLessThan(1);
    });
  }

  it('works out little of the picture for little of it', () => {
    // One cell of 88; each blur before the last, a cell more all round.
    const { share } = compared(width, height, [3, 3, 4], some([5, 3]));
    expect(share).toBeLessThan(0.2);
  });

  it('is the whole picture where all of it is asked for, in pieces', () => {
    const all = noCells(width, height);
    all.asked.fill(1);
    const { wrong, share, longest } = compared(width, height, [6, 6, 7], all);
    expect(wrong).toBe(0);
    expect(share).toBe(1);
    expect(longest).toBe(256);
  });

  it('plans nothing where nothing is asked for', () => {
    const none = noCells(width, height);
    const { blurs, reads } = blurPlan(none, width, height, [5], pieceOf);
    expect(blurs.map(({ runs }) => runs.length)).toEqual([0, 0]);
    expect(reads.asked.some(Boolean)).toBe(false);
  });
});
