import { describe, expect, it } from 'vitest';

import { midtoneShare } from '../../src/adjust/presence';

/* Texture & clarity's float math, past black and white too. */

describe('clarity', () => {
  it('works on the midtones only: none at black or white, nor past them', () => {
    expect(midtoneShare(0.5)).toBe(1);
    expect(midtoneShare(0)).toBe(0);
    expect(midtoneShare(1)).toBe(0);
    // Past them `1 − (2l − 1)²` turns negative: it reversed clarity, eight
    // times over at twice white.
    expect(midtoneShare(2)).toBe(0);
    expect(midtoneShare(-1)).toBe(0);
  });
});
