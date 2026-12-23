import { describe, expect, test } from 'vitest';

import { clearWay } from '../src/widgets/dock/lib/use-clear-of-points';

describe('where the bar over the dock goes', () => {
  const bar = { width: 300, top: 400, bottom: 700 };
  const ways = [490, 960, 20];
  const point = (x: number, y: number) => ({
    left: x - 24,
    top: y - 24,
    right: x + 24,
    bottom: y + 24,
  });

  test('in the middle while it covers nothing', () => {
    expect(clearWay(bar, ways, [])).toBe(490);
    expect(clearWay(bar, ways, [point(640, 370), point(300, 500)])).toBe(490);
  });

  test('else at the right, else at the left, and nowhere when none is clear', () => {
    expect(clearWay(bar, ways, [point(640, 410)])).toBe(960);
    expect(clearWay(bar, ways, [point(640, 500), point(1000, 500)])).toBe(20);
    expect(
      clearWay(bar, ways, [point(640, 500), point(1000, 500), point(100, 500)]),
    ).toBeUndefined();
  });
});
