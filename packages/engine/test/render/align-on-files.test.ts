import { afterAll, describe, expect, it } from 'vitest';
import { REFERENCES_KEPT } from '../../src/file-worker/protocol';
import { alignerOnFiles, warmAligners } from '../../src/render/files';
import { aligner, IDENTITY } from '../../src/stack/align';
import { fileThreads } from './file-threads';

/*
 * The stack's photos lined up on the file workers (here Node threads,
 * `file-threads.ts`), a photo a worker, each as it is given: the warps
 * this thread finds (`aligner`), each its own; null where nothing moved.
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
    const lineUp = alignerOnFiles(reference, W, H);
    const found = await Promise.all(movings.map((moving) => lineUp(moving)));
    expect(found).toEqual(want);
    expect(found.filter(Boolean).length).toBeGreaterThan(4);
    // Another reference after it: worked out again, not the last one's.
    const other = scene(5, 3);
    const again = aligner(other, W, H);
    const lineUpAgain = alignerOnFiles(other, W, H);
    expect(
      await Promise.all(
        movings.slice(0, 3).map((moving) => lineUpAgain(moving)),
      ),
    ).toEqual(
      movings.slice(0, 3).map((moving) => {
        const warp = again(moving);
        return warp === IDENTITY ? null : warp;
      }),
    );
    expect(threads.pool.running.length).toBe(3);
  });

  it('gives a reference again where a worker let it go for newer ones', async () => {
    const reference = scene(1, 2);
    const moving = scene(3, 0);
    const first = alignerOnFiles(reference, W, H);
    const want = aligner(reference, W, H)(moving);
    await first(moving);
    // More references than a worker keeps, each given to every worker.
    for (let k = 0; k <= REFERENCES_KEPT; k++) {
      await alignerOnFiles(scene(k, -k), W, H)(scene(k + 1, -k));
    }
    // The first one's, on every worker again: the same warps.
    const found = await Promise.all(
      [scene(3, 0.5), scene(2.5, 0), scene(3, -0.5)].map((each) => first(each)),
    );
    const here = aligner(reference, W, H);
    expect(found).toEqual(
      [scene(3, 0.5), scene(2.5, 0), scene(3, -0.5)].map((each) => {
        const warp = here(each);
        return warp === IDENTITY ? null : warp;
      }),
    );
    expect(want).not.toBe(IDENTITY);
  });

  it('starts the workers and warms them up before any photo is lined up', async () => {
    // Stopped: the next use starts them again.
    threads.pool.fail(new Error('Stopped for the test.'));
    expect(threads.pool.running.length).toBe(0);
    const asked = threads.asked();
    warmAligners();
    await expect.poll(() => threads.pool.running.length).toBe(3);
    expect(threads.asked()).toBe(asked + 1);
    // Warmed, they find the same warps.
    const reference = scene(2, 1);
    const movings = [scene(3, 0), scene(0.5, 2), scene(-2, -1)];
    const here = aligner(reference, W, H);
    const lineUp = alignerOnFiles(reference, W, H);
    expect(await Promise.all(movings.map((moving) => lineUp(moving)))).toEqual(
      movings.map((moving) => {
        const warp = here(moving);
        return warp === IDENTITY ? null : warp;
      }),
    );
    expect(threads.asked()).toBe(asked + 1);
  });
});
