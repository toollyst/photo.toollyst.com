import { describe, expect, it, vi } from 'vitest';

/*
 * Lining photos up is a function of the two pictures alone: the same two
 * grays line up the same, so a merge's warps are found once (its preview,
 * and every run after an edit that leaves its shots as they were) and
 * given back bit for bit; a gray that differs in one float is lined up
 * again.
 */

const lined = vi.hoisted(() => ({ count: 0 }));
vi.mock('../../src/stack/align', async (original) => {
  const align = await original<typeof import('../../src/stack/align')>();
  return {
    ...align,
    aligner: (...args: Parameters<typeof align.aligner>) => {
      const lineUp = align.aligner(...args);
      return (moving: Float32Array) => {
        lined.count++;
        return lineUp(moving);
      };
    },
  };
});

const { alignerOnFiles, grayKey } = await import('../../src/render/files');

const W = 96;
const H = 64;

function scene(dx: number) {
  const gray = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      gray[y * W + x] =
        0.5 +
        0.3 * Math.sin((x + dx) / 7) * Math.cos(y / 11) +
        0.1 * Math.sign(Math.sin((x + dx) / 23 + y / 19));
    }
  }
  return gray;
}

describe('warps found', () => {
  it('are found once for the same two grays, the same bits', async () => {
    const reference = scene(0);
    const movings = [scene(2), scene(-1.5), scene(3)];
    const lineUp = alignerOnFiles(reference, W, H);
    const first = await Promise.all(movings.map((moving) => lineUp(moving)));
    expect(lined.count).toBe(3);
    // Another run: grays made again, equal to the floats.
    const lineUpAgain = alignerOnFiles(reference.slice(), W, H);
    const again = await Promise.all(
      movings.map((moving) => lineUpAgain(moving.slice())),
    );
    expect(lined.count).toBe(3);
    expect(again).toEqual(first);
    // One float apart: lined up again.
    const nudged = movings[0].slice();
    nudged[5] += 1e-3;
    await alignerOnFiles(reference, W, H)(nudged);
    expect(lined.count).toBe(4);
  });

  it('keys a gray by its size and every float’s bits', () => {
    const gray = scene(1);
    expect(grayKey(gray, W, H)).toBe(grayKey(gray.slice(), W, H));
    expect(grayKey(gray, H, W)).not.toBe(grayKey(gray, W, H));
    const zero = new Float32Array(4);
    const negative = Float32Array.of(-0, 0, 0, 0);
    expect(grayKey(zero, 2, 2)).not.toBe(grayKey(negative, 2, 2));
  });

  it('mixes every bit of every float into the whole key', () => {
    const gray = scene(1);
    const bitsOfKey = (key: string) => BigInt(`0x${key.split(':')[1]}`);
    const base = bitsOfKey(grayKey(gray, W, H));
    const words = new Uint32Array(gray.buffer);
    let fewest = 64;
    for (const at of [0, 7, words.length - 1]) {
      for (let bit = 0; bit < 32; bit++) {
        words[at] ^= 1 << bit;
        const apart = (bitsOfKey(grayKey(gray, W, H)) ^ base)
          .toString(2)
          .replaceAll('0', '').length;
        fewest = Math.min(fewest, apart);
        words[at] ^= 1 << bit;
      }
    }
    // One bit flipped flips about half the key's 64, never a few.
    expect(fewest).toBeGreaterThan(16);
    // Two floats swapped: another key.
    const swapped = gray.slice();
    [swapped[3], swapped[4]] = [swapped[4], swapped[3]];
    expect(grayKey(swapped, W, H)).not.toBe(grayKey(gray, W, H));
  });
});
