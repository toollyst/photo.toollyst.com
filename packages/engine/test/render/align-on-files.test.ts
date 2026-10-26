import { afterAll, describe, expect, it } from 'vitest';
import { alignOnFiles } from '../../src/render/files';
import { aligner, IDENTITY } from '../../src/stack/align';
import { fileThreads } from './file-threads';

/*
 * The stack's photos lined up on the file workers (here Node threads,
 * `file-threads.ts`), a photo a worker, all at once: the warps this thread
 * finds (`aligner`), each, in the photos' order; null where nothing moved.
 */

const threads = fileThreads(3);
afterAll(() => threads.close());

const W = 120;
const H = 80;

function scene(dx: number, dy: number) {
  const gray = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x + dx;
      const v = y + dy;
      gray[y * W + x] =
        0.5 +
        0.3 * Math.sin(u / 7) * Math.cos(v / 11) +
        0.1 * Math.sign(Math.sin(u / 23 + v / 19));
    }
  }
  return gray;
}

describe('Lining photos up on the file workers', () => {
  it('finds each photo’s warp, as this thread does', async () => {
    const reference = scene(0, 0);
    const movings = [
      scene(2, -1),
      scene(-3.5, 0.5),
      scene(0.25, 2),
      scene(1, 1),
      scene(-1, -2),
      scene(4, 0),
      scene(0, 0),
    ];
    const here = aligner(reference, W, H);
    const want = movings.map((moving) => {
      const warp = here(moving);
      return warp === IDENTITY ? null : warp;
    });
    const found = await alignOnFiles(reference, movings, W, H);
    expect(found).toEqual(want);
    expect(found.filter(Boolean).length).toBeGreaterThan(4);
    // Another reference after it: worked out again, not the last one's.
    const other = scene(5, 3);
    const again = aligner(other, W, H);
    expect(await alignOnFiles(other, movings.slice(0, 3), W, H)).toEqual(
      movings.slice(0, 3).map((moving) => {
        const warp = again(moving);
        return warp === IDENTITY ? null : warp;
      }),
    );
    expect(threads.pool.running.length).toBe(3);
  });
});
