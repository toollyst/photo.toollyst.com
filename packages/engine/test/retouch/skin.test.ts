import { describe, expect, it } from 'vitest';

import type { LevelPixels, Pixels } from '../../src/retouch/pixels';
import { type SkinArea, smoothSkin } from '../../src/retouch/skin';
import { picture } from './helpers';

/*
 * A patch of skin `side` px square, the face `side / 2` tall: an even tone
 * with pores (a fine ±8 pattern) and a red blotch 3% of the face wide in the
 * middle. The skin is a disc; past it nothing may change.
 */
const skin = (side: number, pores = true) =>
  picture(side, side, (x, y) => {
    const d2 = (x - side / 2) ** 2 + (y - side / 2) ** 2;
    const blotch = 30 * Math.exp(-d2 / (2 * (0.03 * (side / 2)) ** 2));
    const pore = pores ? ((x + y) % 2 ? 8 : -8) : 0;
    return [190 + blotch + pore, 140 + pore, 120 + pore];
  });

/** The disc of skin, on a grid `cell` px a cell. */
function disc(side: number, cell = 1): SkinArea {
  const width = Math.round(side / cell);
  const mask = new Float32Array(width * width);
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const r = Math.hypot(x + 0.5 - width / 2, y + 0.5 - width / 2) * cell;
      mask[y * width + x] = r < side * 0.3 ? 1 : 0;
    }
  }
  return {
    box: { x: 0, y: 0, width: side, height: side },
    grid: { width, height: width },
    mask,
    size: side / 2,
  };
}

/** The red in a box `r` px round the middle, less the red farther out (averaged over pores). */
function blotchOf({ data, width }: Pixels, r: number) {
  const mean = (x0: number, y0: number, s: number) => {
    let sum = 0;
    for (let y = y0; y < y0 + s; y++) {
      for (let x = x0; x < x0 + s; x++) sum += data[(y * width + x) * 4];
    }
    return sum / (s * s);
  };
  const c = width / 2;
  return mean(c - r, c - r, 2 * r) - mean(c - 0.2 * width, c - 2 * r, 2 * r);
}

/** How strong the finest detail is in a patch away from the blotch: the mean |pixel − its right neighbour|. */
function poresOf({ data, width }: Pixels) {
  let sum = 0;
  let n = 0;
  const from = Math.round(width * 0.3);
  for (let y = from; y < from + 20; y++) {
    for (let x = from; x < from + 20; x++) {
      const at = (y * width + x) * 4 + 1;
      sum += Math.abs(data[at] - data[at + 4]);
      n++;
    }
  }
  return sum / n;
}

describe('smoothSkin', () => {
  it('evens out a blotch and keeps the pores', () => {
    const before = skin(400);
    const after = skin(400);
    smoothSkin(after, disc(400), { smooth: 1, texture: 1 });
    expect(blotchOf(before, 4)).toBeGreaterThan(15);
    expect(blotchOf(after, 4)).toBeLessThan(blotchOf(before, 4) * 0.4);
    expect(poresOf(after)).toBeGreaterThan(poresOf(before) * 0.9);
  });

  it('softens the texture when asked to keep less of it', () => {
    const before = skin(400);
    const after = skin(400);
    smoothSkin(after, disc(400), { smooth: 1, texture: 0 });
    expect(poresOf(after)).toBeLessThan(poresOf(before) * 0.2);
  });

  it('changes nothing past the skin, nor at strength 0', () => {
    const before = skin(400);
    const after = skin(400);
    smoothSkin(after, disc(400), { smooth: 1, texture: 0.5 });
    for (const [x, y] of [
      [10, 10],
      [200, 70],
      [330, 330],
      [399, 200],
    ]) {
      const at = (y * 400 + x) * 4;
      expect([...after.data.subarray(at, at + 4)]).toEqual([
        ...before.data.subarray(at, at + 4),
      ]);
    }
    const still = skin(400);
    smoothSkin(still, disc(400), { smooth: 0, texture: 0 });
    expect(still.data.every((n, i) => n === before.data[i])).toBe(true);
  });

  it('works the same on a coarser grid, as for a large face', () => {
    const fine = skin(400);
    const coarse = skin(400);
    smoothSkin(fine, disc(400), { smooth: 1, texture: 1 });
    smoothSkin(coarse, disc(400, 2), { smooth: 1, texture: 1 });
    expect(Math.abs(blotchOf(fine, 4) - blotchOf(coarse, 4))).toBeLessThan(3);
    expect(poresOf(coarse)).toBeGreaterThan(poresOf(skin(400)) * 0.9);
  });

  it('evens a preview and the full-size picture alike', () => {
    const preview = skin(200, false);
    const full = skin(400, false);
    const before = blotchOf(skin(200, false), 3);
    smoothSkin(preview, disc(200), { smooth: 0.6, texture: 1 });
    smoothSkin(full, disc(400), { smooth: 0.6, texture: 1 });
    const left = blotchOf(preview, 3) / before;
    expect(left).toBeLessThan(0.8);
    expect(
      Math.abs(left - blotchOf(full, 6) / blotchOf(skin(400, false), 6)),
    ).toBeLessThan(0.1);
  });
});

describe('smoothSkin on levels (the GPU engine)', () => {
  /** The skin as unrounded levels, a third of a level off each byte. */
  const levelsOf = (pixels: Pixels): LevelPixels => ({
    width: pixels.width,
    height: pixels.height,
    data: Float32Array.from(pixels.data, (v, i) =>
      i % 4 === 3 ? v : v + 1 / 3,
    ),
  });

  it('smooths as on bytes, unrounded', () => {
    const bytes = skin(200);
    const levels = levelsOf(bytes);
    smoothSkin(bytes, disc(200), { smooth: 1, texture: 0.5 });
    smoothSkin(levels, disc(200), { smooth: 1, texture: 0.5 });
    let most = 0;
    let unrounded = 0;
    for (let i = 0; i < bytes.data.length; i++) {
      most = Math.max(most, Math.abs(levels.data[i] - bytes.data[i]));
      if (Math.abs(levels.data[i] - Math.round(levels.data[i])) > 0.01) {
        unrounded++;
      }
    }
    // A third of a level in, half a level of rounding on bytes.
    expect(most).toBeLessThan(1);
    expect(unrounded).toBeGreaterThan(0);
  });

  it('keeps light past white', () => {
    const levels = levelsOf(skin(200));
    for (let i = 0; i < levels.data.length; i += 4) levels.data[i] += 200;
    smoothSkin(levels, disc(200), { smooth: 1, texture: 1 });
    let most = 0;
    for (let i = 0; i < levels.data.length; i += 4) {
      most = Math.max(most, levels.data[i]);
    }
    expect(most).toBeGreaterThan(255);
  });

  it('smooths a box cut out as it does in the whole picture', () => {
    const whole = levelsOf(skin(200));
    const area = disc(120);
    const box = { x: 40, y: 50, width: 120, height: 120 };
    const cut: LevelPixels = {
      width: box.width,
      height: box.height,
      data: new Float32Array(box.width * box.height * 4),
    };
    for (let y = 0; y < box.height; y++) {
      const from = ((y + box.y) * whole.width + box.x) * 4;
      cut.data.set(
        whole.data.subarray(from, from + box.width * 4),
        y * box.width * 4,
      );
    }
    smoothSkin(whole, { ...area, box }, { smooth: 1, texture: 0.3 });
    smoothSkin(cut, area, { smooth: 1, texture: 0.3 });
    for (let y = 0; y < box.height; y++) {
      const from = ((y + box.y) * whole.width + box.x) * 4;
      expect([
        ...cut.data.subarray(y * box.width * 4, (y + 1) * box.width * 4),
      ]).toEqual([...whole.data.subarray(from, from + box.width * 4)]);
    }
  });
});
