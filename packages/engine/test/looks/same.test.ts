import { describe, expect, it } from 'vitest';

import {
  alikeHashes,
  isSamePicture,
  type SmallLook,
  smallLook,
} from '../../src/looks/same';

/** A drawn picture at any size: `moved` is how far a figure in it went, of its width. */
function drawn(
  width: number,
  { seed = 1, moved = 0, noise = 0, light = 1 } = {},
) {
  const height = Math.round((width * 2) / 3);
  const data = new Uint8ClampedArray(width * height * 4);
  let random = seed * 9301;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / width;
      let value =
        120 +
        50 * Math.sin(u * 9 * seed + 1) * Math.cos(v * 13 + seed) +
        30 * Math.sin(u * 31 + v * 23 * seed);
      if (Math.hypot(u - 0.4 - moved, v - 0.3) < 0.06) value = 20;
      random = (random * 1103515245 + 12345) % 2147483648;
      value = value * light + (random / 2147483648 - 0.5) * noise;
      data.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  return smallLook(data, width, height);
}

function pairs(looks: readonly SmallLook[]) {
  const steps = alikeHashes(looks.map(({ hash }) => hash));
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

describe('a picture kept twice', () => {
  const whole = drawn(900);

  it('is one made smaller, packed again or a little lighter', () => {
    for (const copy of [
      drawn(400),
      drawn(260, { noise: 10 }),
      drawn(900, { noise: 24 }),
      drawn(900, { light: 1.05 }),
    ]) {
      expect(isSamePicture(whole, copy)).toBe(true);
      expect(isSamePicture(copy, whole)).toBe(true);
      expect(pairs([whole, drawn(900, { seed: 2 }), copy])).toEqual([[0, 2]]);
    }
  });

  it('is not one where something moved, another picture, or another shape of it', () => {
    expect(isSamePicture(whole, drawn(900, { moved: 0.01 }))).toBe(false);
    expect(isSamePicture(whole, drawn(900, { seed: 2 }))).toBe(false);
    const cut = smallLook(new Uint8ClampedArray(300 * 300 * 4), 300, 300);
    expect(isSamePicture(whole, cut)).toBe(false);
  });

  it('a plain one is like another as plain', () => {
    const plain = (value: number) =>
      smallLook(new Uint8ClampedArray(60 * 40 * 4).fill(value), 60, 40);
    expect(isSamePicture(plain(255), plain(255))).toBe(true);
    // What is clear is white.
    expect(isSamePicture(plain(255), plain(0))).toBe(true);
  });
});
