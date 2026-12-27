import { expect, test } from 'vitest';
import { seededRandom } from '../../src/render/random';
import { nearestIn, treeSteps } from '../../src/retouch/nearest';
import { finish } from '../../src/selection/edging/plane';

test.each([
  [5000, 28, 24],
  [700, 3, 8],
  [10, 4, 24],
])(
  'the nearest of %i points of %i numbers are those a look at every one finds',
  (count, size, most) => {
    const random = seededRandom(7);
    // Clumped, some alike, as places of a photo are.
    const values = Float32Array.from(
      { length: count * size },
      (_, i) => Math.round(random() * 40) * (i % size < 3 ? 4 : 1),
    );
    const near = nearestIn(finish(treeSteps(values, size)), most);
    for (let q = 0; q < 40; q++) {
      const point = Float32Array.from({ length: size }, () => random() * 60);
      const all = Array.from({ length: count }, (_, i) => {
        let sum = 0;
        for (let d = 0; d < size; d++) {
          sum += (values[i * size + d] - point[d]) ** 2;
        }
        return sum;
      }).sort((a, b) => a - b);
      const held = near.ask(point);
      expect(held).toBe(Math.min(most, count));
      const far = Array.from(near.far.subarray(0, held));
      for (const [i, value] of far.entries())
        expect(value).toBeCloseTo(all[i], 6);
      // Each once, and as far as it is said to be.
      expect(new Set(near.which.subarray(0, held)).size).toBe(held);
    }
  },
);

test('after enough looks among grain, those met by then: as far as they are said to be, and near', () => {
  const random = seededRandom(9);
  const [count, size] = [20_000, 28];
  const values = Float32Array.from({ length: count * size }, () => random());
  const tree = finish(treeSteps(values, size));
  const all = nearestIn(tree, 12);
  const some = nearestIn(tree, 12, 1500);
  for (let q = 0; q < 20; q++) {
    const point = Float32Array.from({ length: size }, () => random());
    expect(all.ask(point)).toBe(12);
    expect(some.ask(point)).toBe(12);
    some.which.forEach((which, i) => {
      let sum = 0;
      for (let d = 0; d < size; d++) {
        sum += (values[which * size + d] - point[d]) ** 2;
      }
      expect(some.far[i]).toBeCloseTo(sum, 6);
    });
    expect(some.far[0]).toBeGreaterThanOrEqual(all.far[0]);
    expect(some.far[11]).toBeLessThan(all.far[11] * 1.6);
  }
});
