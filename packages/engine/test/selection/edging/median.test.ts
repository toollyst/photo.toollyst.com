import { describe, expect, it } from 'vitest';
import {
  depthByColor,
  guidedDepth,
} from '../../../src/selection/edging/guided-all';
import { medianRound } from '../../../src/selection/edging/median';
import { finish } from '../../../src/selection/edging/plane';
import { boxesOf, skin } from '../../filters/depth-scenes';

/* The middle word round each pixel is the one that putting them in order gives. */

type Words = { width: number; height: number; data: Uint16Array };

function sortedAt({ width, height, data }: Words, r: number, p: number) {
  const [px, py] = [p % width, Math.floor(p / width)];
  const round: number[] = [];
  for (let j = -r; j <= r; j++) {
    const y = Math.min(height - 1, Math.max(0, py + j));
    for (let i = -r; i <= r; i++) {
      round.push(data[y * width + Math.min(width - 1, Math.max(0, px + i))]);
    }
  }
  return round.sort((a, b) => a - b)[round.length >> 1];
}

/** Words all over the 16 bits, some of them many times over. */
function mixed(width: number, height: number, seed = 3): Words {
  let r = seed;
  const data = Uint16Array.from({ length: width * height }, () => {
    r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff;
    const word = (r >> 8) & 0xffff;
    return word % 3 ? word : word & 0xf000;
  });
  return { width, height, data };
}

describe('the middle word round each pixel', () => {
  it.each([
    [61, 47, 2],
    [61, 47, 6],
    [40, 5, 4],
    [3, 30, 4],
    [1, 1, 2],
  ])('is the sorted one, %i × %i, %i round', (width, height, r) => {
    const from = mixed(width, height);
    const to = from.data.slice();
    finish(medianRound(to, from, r));
    expect([...to]).toEqual([...from.data].map((_, p) => sortedAt(from, r, p)));
  });

  it('is so in a finer depth over the lines of its tiles', () => {
    const { data, width, height, map } = skin();
    const read = boxesOf(data, width);
    const grainy = finish(guidedDepth(map, { width, height }, read));
    const { data: now } = finish(depthByColor(map, { width, height }, read));
    // A cell of the map is six pixels.
    for (const at of [512, 1024]) {
      for (let k = -8; k < 8; k++) {
        for (let q = 3; q < height; q += 37) {
          const p = q * width + at + k;
          expect(now[p]).toBe(sortedAt(grainy, 6, p));
        }
        for (let x = 700; x < 960 && at < height; x += 7) {
          const p = (at + k) * width + x;
          expect(now[p]).toBe(sortedAt(grainy, 6, p));
        }
      }
    }
  });
});
