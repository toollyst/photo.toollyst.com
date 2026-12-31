import { describe, expect, it } from 'vitest';

import { MADE_TIPS, madeTip } from '../../src/brush/made-tips';
import { decodeTip, isTip } from '../../src/core/brush/brush-tip';

describe('tips made by code', () => {
  it.each(MADE_TIPS)('%s is some paint, all of it on the tip', (name) => {
    const { width, height, data } = madeTip(name);
    let [sum, edge] = [0, 0];
    data.forEach((n, i) => {
      const [x, y] = [i % width, Math.floor(i / width)];
      sum += n;
      if (!x || !y || x === width - 1 || y === height - 1) {
        edge = Math.max(edge, n);
      }
    });
    const share = sum / data.length / 255;
    expect(share).toBeGreaterThan(0.015);
    expect(share).toBeLessThan(0.75);
    expect(edge).toBeLessThan(16);
    expect(Math.max(...data)).toBeGreaterThan(150);
  });

  it('are told by their name in a brush', () => {
    expect(isTip('made:leaf')).toBe(true);
    expect(isTip('made:nothing')).toBe(false);
    expect(decodeTip('made:leaf')).toBe(madeTip('leaf'));
  });
});
