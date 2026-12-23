import { describe, expect, it } from 'vitest';
import { gapsOf, passTimes } from '../../src/render/bench-passes';
import {
  answerKey,
  forgetModelAnswers,
  viewOf,
} from '../../src/render/model-answers';

/*
 * The G5 bench's look inside a run (`bench-passes.ts`): the GPU's stamps
 * summed by pass, the CPU's time between what it asks; and what a model
 * said forgotten between timed runs, so it looks at each picture anew.
 */

describe('a run looked into', () => {
  it('sums each pass’s stamps, the longest first', () => {
    const stamps = new BigUint64Array([
      0n,
      2_000_000n,
      2_000_000n,
      9_000_000n,
      9_000_000n,
      10_500_000n,
      // A pass the adapter gave no stamps of.
      0n,
      0n,
    ]);
    expect(
      passTimes(['search 4×4', 'search 8×8', 'search 4×4', 'vote 1×1'], stamps),
    ).toEqual([
      { pass: 'search 8×8', count: 1, ms: 7 },
      { pass: 'search 4×4', count: 2, ms: 3.5 },
      { pass: 'vote 1×1', count: 1, ms: 0 },
    ]);
  });

  it('tells where the CPU was alone', () => {
    expect(
      gapsOf([
        { what: 'start', at: 0 },
        { what: 'map 16 bytes', at: 1 },
        { what: 'mapped 16 bytes', at: 41 },
        { what: 'submit', at: 41.5 },
      ]),
    ).toEqual([{ from: 'map 16 bytes', to: 'mapped 16 bytes', at: 1, ms: 40 }]);
  });
});

describe('what a model said of a picture', () => {
  it('is kept by the picture its views show, until forgotten', () => {
    const picture = {};
    const view = {};
    viewOf(view, picture);
    const kept = answerKey(view);
    expect(answerKey(picture)).toBe(kept);
    forgetModelAnswers();
    const again = answerKey(view);
    expect(again).not.toBe(kept);
    expect(answerKey(picture)).toBe(again);
    forgetModelAnswers();
    expect(answerKey(picture)).not.toBe(again);
  });
});
