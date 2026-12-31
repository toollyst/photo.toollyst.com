import { describe, expect, it } from 'vitest';

import { straightenWarp } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const quad = (...points: number[]) => ({ erase: false, size: 1, points });

/** Two walls sharing an edge, their corners moved a little off upright. */
function walls() {
  const left = quad(0.1, 0.2, 0.5, 0.1, 0.5, 0.9, 0.1, 0.8);
  const right = quad(0.5, 0.1, 0.9, 0.2, 0.9, 0.8, 0.5, 0.9);
  return layered(EMPTY, 'layer:perspective-warp', {
    values: {
      planes: [left, right],
      warped: [
        quad(0.1, 0.2, 0.52, 0.1, 0.48, 0.9, 0.12, 0.8),
        quad(0.52, 0.1, 0.9, 0.25, 0.9, 0.75, 0.48, 0.9),
      ],
    },
  });
}

const points = (photo: ReturnType<typeof walls>['photo'], id: string) =>
  (
    (photo.steps.find((step) => step.id === id)?.values.warped ?? []) as {
      points: number[];
    }[]
  ).map((stroke) => stroke.points);

describe('straightening a perspective warp', () => {
  it('stands near upright edges up, a shared corner moving as one', () => {
    const { photo, id } = walls();
    const done = after(photo, straightenWarp(photo, id, 'vertical', 1));
    const [left, right] = points(done, id);
    // The shared edge: both walls' corners at x 0.5, still together.
    expect(left[2]).toBeCloseTo(0.5);
    expect(left[4]).toBeCloseTo(0.5);
    expect(right[0]).toBeCloseTo(0.5);
    expect(right[6]).toBeCloseTo(0.5);
    // The left wall's outer edge too; the slanted tops stay slanted.
    expect(left[0]).toBeCloseTo(0.11);
    expect(left[6]).toBeCloseTo(0.11);
    expect(right[3]).toBeCloseTo(0.25);
  });

  it('levels near level edges only when asked, and does nothing twice', () => {
    const { photo, id } = walls();
    const level = after(photo, straightenWarp(photo, id, 'horizontal', 1));
    const [left, right] = points(level, id);
    // Both tops level on one line through their shared corner; the
    // uprights left slanted.
    expect(left[1]).toBeCloseTo(left[3], 3);
    expect(right[1]).toBeCloseTo(left[3], 3);
    expect(right[3]).toBeCloseTo(left[3], 3);
    expect(left[4]).toBeCloseTo(0.48);
    const both = after(photo, straightenWarp(photo, id, 'both', 1));
    expect(straightenWarp(both, id, 'both', 1)).toBeNull();
    expect(straightenWarp(photo, 'nope', 'both', 1)).toBeNull();
  });
});
