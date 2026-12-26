import { describe, expect, it } from 'vitest';

import { inpaint, inpaintSteps } from '../../src/retouch/patch-match';
import type { Pixels } from '../../src/retouch/pixels';
import { boxHole, channel, picture } from './helpers';

const stripes = (x: number): [number, number, number] =>
  x % 8 < 4 ? [230, 230, 230] : [30, 60, 90];

describe('inpaint', () => {
  it('rebuilds stripes under a box from the stripes around it', () => {
    const [w, h] = [96, 96];
    const image = picture(w, h, (x, y) =>
      x >= 40 && x < 56 && y >= 40 && y < 56 ? [255, 0, 0] : stripes(x),
    );
    const hole = boxHole(w, h, { x: 40, y: 40, width: 16, height: 16 });
    const filled = inpaint(image, hole, { seed: 3 });
    let error = 0;
    let red = 0;
    for (let y = 40; y < 56; y++) {
      for (let x = 40; x < 56; x++) {
        const [r, g] = [channel(filled, x, y, 0), channel(filled, x, y, 1)];
        if (r > 200 && g < 50) red++;
        error += Math.abs(r - stripes(x)[0]);
      }
    }
    expect(red).toBe(0);
    // The stripes line up again.
    expect(error / 256).toBeLessThan(40);
    // Outside the hole nothing changes.
    expect(channel(filled, 2, 2)).toBe(stripes(2)[0]);
  });

  it('fills flat color with that color', () => {
    const image = picture(64, 64, (x, y) =>
      x > 20 && x < 30 && y > 20 && y < 30 ? [0, 0, 0] : [10, 120, 200],
    );
    const hole = boxHole(64, 64, { x: 21, y: 21, width: 9, height: 9 });
    const filled = inpaint(image, hole);
    expect(channel(filled, 25, 25, 0)).toBe(10);
    expect(channel(filled, 25, 25, 1)).toBe(120);
    expect(channel(filled, 25, 25, 2)).toBe(200);
  });

  it('takes patches only from the sampling area', () => {
    const [w, h] = [128, 64];
    const blue: [number, number, number] = [10, 120, 200];
    const image = picture(w, h, (x) => (x < 64 ? stripes(x) : blue));
    const hole = boxHole(w, h, { x: 20, y: 24, width: 16, height: 16 });
    const meanRed = (filled: ReturnType<typeof inpaint<Pixels>>) => {
      let sum = 0;
      for (let y = 24; y < 40; y++) {
        for (let x = 20; x < 36; x++) sum += channel(filled, x, y, 0);
      }
      return sum / 256;
    };
    // Around it, the stripes.
    expect(meanRed(inpaint(image, hole, { seed: 2 }))).toBeGreaterThan(100);
    // The stripes left out: only the blue to sample.
    const avoid = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < 64; x++) avoid[y * w + x] = 1;
    }
    const filled = inpaint(image, hole, { seed: 2, avoid });
    expect(meanRed(filled)).toBeLessThan(30);
    // Outside the hole nothing changes.
    expect(channel(filled, 2, 2)).toBe(stripes(2)[0]);
  });

  it('gives the same fill for the same seed', () => {
    const image = picture(80, 80, (x, y) => [
      (x * 37 + y * 11) % 256,
      x * 3,
      y * 3,
    ]);
    const hole = boxHole(80, 80, { x: 30, y: 30, width: 20, height: 12 });
    const a = inpaint(image, hole, { seed: 7 });
    const b = inpaint(image, hole, { seed: 7 });
    expect(a.data).toEqual(b.data);
  });

  it('smooths over a hole with nowhere to copy from', () => {
    const image = picture(12, 12, (x) => [x * 20, 0, 0]);
    const hole = boxHole(12, 12, { x: 3, y: 3, width: 6, height: 6 });
    const filled = inpaint(image, hole);
    expect(Math.abs(channel(filled, 6, 6) - 120)).toBeLessThan(20);
  });

  it('comes in steps, told how far it is, and the same whoever takes them', () => {
    const image = picture(300, 300, (x, y) => [
      stripes(x)[0],
      (x * 7 + y * 3) % 256,
      y % 256,
    ]);
    const hole = boxHole(300, 300, { x: 80, y: 90, width: 120, height: 90 });
    const told: number[] = [];
    const steps = inpaintSteps(image, hole, { seed: 4 }, (done) =>
      told.push(done),
    );
    let count = 0;
    let step = steps.next();
    while (!step.done) {
      count += 1;
      step = steps.next();
    }
    // Many of them, so a fill no longer wanted is left soon.
    expect(count).toBeGreaterThan(100);
    expect(told.length).toBeGreaterThan(20);
    expect(told).toEqual([...told].sort((a, b) => a - b));
    expect(told[0]).toBeGreaterThan(0);
    expect(told.at(-1)).toBeCloseTo(1, 5);
    expect(step.value.data).toEqual(inpaint(image, hole, { seed: 4 }).data);
  });
});
