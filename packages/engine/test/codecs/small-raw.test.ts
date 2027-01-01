import { expect, it } from 'vitest';

import {
  isSmallRaw,
  packSmallRaw,
  unpackSmallRaw,
} from '../../src/codecs/small-raw';

/** A scene from deep shade to full light across it. */
function scene(width: number, height: number) {
  const data = new Uint16Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const light = 2 ** ((16 * x) / (width - 1)) - 1;
      const i = (y * width + x) * 3;
      data[i] = light;
      data[i + 1] = light * 0.7;
      data[i + 2] = light * (0.3 + (0.5 * y) / height);
    }
  }
  return { width, height, data };
}

it('keeps a RAW’s light, at every brightness, at its own size', async () => {
  const raw = scene(900, 600);
  const file = await packSmallRaw(raw, 450);
  expect(isSmallRaw(file)).toBe(true);
  expect(file.length).toBeLessThan(450 * 300 * 6 * 0.5);
  const back = await unpackSmallRaw(file);
  expect([back.width, back.height]).toEqual([900, 600]);
  for (let x = 20; x < 880; x += 37) {
    for (const y of [10, 300, 590]) {
      for (let c = 0; c < 3; c++) {
        const i = (y * 900 + x) * 3 + c;
        const is = raw.data[i];
        // Within 3% of it, or a few of the 65 536 levels in the deepest shade.
        expect(Math.abs(back.data[i] - is)).toBeLessThan(
          Math.max(6, is * 0.03),
        );
      }
    }
  }
});

it('is the whole light where it is made small, clipped whites too', async () => {
  const data = new Uint16Array(4 * 4 * 3).map((_, i) =>
    (i / 3) & 1 ? 65535 : 0,
  );
  const back = await unpackSmallRaw(
    await packSmallRaw({ width: 4, height: 4, data }, 2),
  );
  // Half of each: half the light, not half the code.
  for (const value of back.data)
    expect(Math.abs(value - 32768)).toBeLessThan(20);
  const white = new Uint16Array(300).fill(65535);
  const all = await unpackSmallRaw(
    await packSmallRaw({ width: 10, height: 10, data: white }, 5),
  );
  expect(new Set(all.data)).toEqual(new Set([65535]));
});

it('says so of a file that is none, or damaged', async () => {
  await expect(unpackSmallRaw(new Uint8Array(40))).rejects.toThrow();
  const file = await packSmallRaw(scene(60, 40), 30);
  new DataView(file.buffer).setUint32(12, 31, true);
  await expect(unpackSmallRaw(file)).rejects.toThrow();
});
