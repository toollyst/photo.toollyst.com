import { describe, expect, it } from 'vitest';

import { beforeAfterPage, normalizeBeforeAfter } from '../../src';

const SIZE = { width: 3000, height: 2000 };
const TWO = { before: 'b', after: 'a' };
const ROOM = 100_000;

const placed = (steps: ReturnType<typeof beforeAfterPage>['steps']) =>
  steps
    .filter(({ toolId }) => toolId === 'layer:image')
    .map(({ values }) => values);

describe('a photo before and after in one picture', () => {
  it('stands beside each other or one over the other, with the gap and margin asked', () => {
    const side = beforeAfterPage(
      normalizeBeforeAfter({ gap: 2, margin: 1, labels: null }),
      SIZE,
      TWO,
      ROOM,
    );
    // 20 margin, 3000, 40 gap, 3000, 20.
    expect(side).toMatchObject({ width: 6080, height: 2040, each: SIZE });
    const [before, after] = placed(side.steps);
    expect(before).toMatchObject({ photos: ['b'] });
    expect(after).toMatchObject({ photos: ['a'] });
    const stack = beforeAfterPage(
      normalizeBeforeAfter({ layout: 'stack', gap: 0, labels: null }),
      SIZE,
      TWO,
      ROOM,
    );
    expect(stack).toMatchObject({ width: 3000, height: 4000 });
  });

  it('parts one picture at the line, the after from it on', () => {
    const split = beforeAfterPage(
      normalizeBeforeAfter({ layout: 'split', at: 25, long: 1500 }),
      SIZE,
      TWO,
      ROOM,
    );
    expect(split).toMatchObject({ width: 1500, height: 1000 });
    const [before, after] = placed(split.steps);
    expect(before.placement).toEqual(after.placement);
    expect(after).toMatchObject({
      mask: 'rect',
      maskArea: { x: 0.25, width: 0.75 },
    });
    // A line and a word at each side.
    expect(split.steps.map(({ toolId }) => toolId)).toEqual([
      'layer:image',
      'layer:image',
      'layer:shape',
      'layer:text',
      'layer:text',
    ]);
  });

  it('is never larger than there is room for, nor enlarged', () => {
    const settings = normalizeBeforeAfter({ gap: 0, long: 50_000 });
    expect(beforeAfterPage(settings, SIZE, TWO, ROOM).width).toBe(6000);
    expect(beforeAfterPage(settings, SIZE, TWO, 3000).width).toBe(3000);
  });

  it('takes unknown values as they were', () => {
    expect(
      normalizeBeforeAfter({ layout: 'pile', gap: -1, labels: { size: 6 } }),
    ).toMatchObject({
      layout: 'side',
      gap: 0,
      labels: { before: 'Before', size: 6 },
    });
  });
});
