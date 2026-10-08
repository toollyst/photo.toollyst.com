import { describe, expect, it } from 'vitest';

import { healPatch, solveMembrane } from '../../src/retouch/membrane';
import { boxHole, channel, discHole, picture } from './helpers';

describe('solveMembrane', () => {
  it('fills a hole in a plane with the same plane', () => {
    const [w, h] = [64, 48];
    const values = new Float32Array(w * h);
    const known = new Uint8Array(w * h).fill(1);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const inside = x >= 10 && x < 54 && y >= 8 && y < 40;
        values[y * w + x] = inside ? 0 : x + 2 * y;
        if (inside) known[y * w + x] = 0;
      }
    }
    solveMembrane(values, known, w, h, 1);
    let worst = 0;
    for (let y = 8; y < 40; y++) {
      for (let x = 10; x < 54; x++) {
        worst = Math.max(worst, Math.abs(values[y * w + x] - (x + 2 * y)));
      }
    }
    expect(worst).toBeLessThan(1.5);
  });

  it('leaves the known values alone', () => {
    const values = Float32Array.from([1, 2, 3, 4, 0, 6, 7, 8, 9]);
    const known = Uint8Array.from([1, 1, 1, 1, 0, 1, 1, 1, 1]);
    solveMembrane(values, known, 3, 3, 1);
    expect([...values]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe('healPatch', () => {
  it('keeps the copied texture and takes on the color around the stroke', () => {
    const [w, h] = [40, 40];
    // The stroke is on flat light gray; the copy is a dark checkerboard.
    const dest = picture(w, h, () => [200, 200, 200]);
    const source = picture(w, h, (x, y) =>
      (x + y) % 2 ? [60, 60, 60] : [40, 40, 40],
    );
    const hole = discHole(w, h, 20, 20, 12);
    const healed = healPatch(dest, source, hole);
    // The middle is about as light as around it, and still a checkerboard.
    const a = channel(healed, 20, 20);
    const b = channel(healed, 21, 20);
    expect((a + b) / 2).toBeGreaterThan(185);
    expect((a + b) / 2).toBeLessThan(215);
    expect(Math.abs(a - b)).toBeGreaterThan(15);
    // Outside the stroke, nothing moves.
    expect(channel(healed, 2, 2)).toBe(200);
  });

  it('matches a gradient around the stroke', () => {
    const [w, h] = [50, 30];
    const dest = picture(w, h, (x) => [x * 4, 100, 100]);
    const source = picture(w, h, () => [128, 100, 100]);
    const hole = boxHole(w, h, { x: 10, y: 5, width: 30, height: 20 });
    const healed = healPatch(dest, source, hole);
    for (const x of [12, 25, 38]) {
      expect(Math.abs(channel(healed, x, 15) - x * 4)).toBeLessThan(4);
    }
  });
});
