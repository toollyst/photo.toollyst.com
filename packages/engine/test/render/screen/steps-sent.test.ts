import { expect, test } from 'vitest';

import type { StepJob } from '../../../src/render/protocol';
import { inFull, shortened } from '../../../src/render/screen/steps-sent';

const job = (id: string): StepJob => ({ id, enabled: true, layers: [] });
const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(job);

test('the first time all are sent', () => {
  expect(shortened([a, b], undefined)).toEqual([a, b]);
  expect(shortened([a, b], [])).toEqual([a, b]);
  expect(inFull([a, b])).toEqual([a, b]);
});

test('only what is another is sent, wherever the rest went', () => {
  const before = [a, b, c];
  const changed = { ...b, enabled: false };
  expect(shortened([a, changed, c], before)).toEqual([0, changed, 2]);
  for (const now of [[a, changed, c], [c, a], [d, a, b, c], [b, d, c, a], []]) {
    expect(inFull(shortened(now, before), before)).toEqual(now);
  }
  expect(shortened([d, a, b, c], before)).toEqual([d, 0, 1, 2]);
});

test('one that says the same but was made again is sent', () => {
  const again = { ...a };
  expect(shortened([again], [a])[0]).toBe(again);
});
