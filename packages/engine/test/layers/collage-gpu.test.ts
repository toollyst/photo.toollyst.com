import { describe, expect, it } from 'vitest';

import { getLayerSpec } from '../../src/layers';
import { regionOf, regionsApart } from '../../src/layers/collage/gpu';
import { MOST_CELLS } from '../../src/layers/collage/mix';
import { collagePlan } from '../../src/layers/collage/plan';
import { LAYOUTS } from '../../src/layers/collage/spec';
import { layerSchema } from '../../src/layers/define';
import { normalizeProps } from '../../src/schema';

/*
 * Where the GPU collage mixes each cell (`layers/collage/gpu.ts`): the
 * pixels round it, and whether they meet another cell's, which decides
 * whether what is under a cell is read back or is the background.
 */

const props = (given: Record<string, unknown>) =>
  // biome-ignore lint/suspicious/noExplicitAny: the collage's own values
  normalizeProps(layerSchema(getLayerSpec('collage') as any), given) as any;

/** The bench's two photos at 24 MP: this one and the other (`otherPhotoOf`). */
const regionsOf = (given: Record<string, unknown>) => {
  const images = [
    { width: 6000, height: 4000 },
    { width: 3300, height: 3200 },
  ];
  const plan = collagePlan(images, props(given), 1);
  const size = {
    width: Math.round(plan.width),
    height: Math.round(plan.height),
  };
  return {
    plan,
    regions: plan.cells.flatMap((cell) => regionOf(cell, size) ?? []),
  };
};

describe('the GPU collage', () => {
  it("keeps the bench's cells apart, each a pixel past its box", () => {
    // The bench's values (`benchProps`): a quarter of the way to the most.
    const { plan, regions } = regionsOf({
      width: 3800,
      gap: 3.625,
      padding: 6,
      radius: 12.5,
    });
    expect(regionsApart(regions)).toBe(true);
    expect(regions[0]).toEqual({ x: 227, y: 227, width: 1606, height: 1606 });
    // Both photos shrink into their cells: read from their halves, never 1:1.
    const [first, second] = plan.cells.map(({ drawn }) => drawn);
    expect(first?.w).toBeCloseTo((6000 * 1603.125) / 4000, 6);
    expect(second?.h).toBeCloseTo((3200 * 1603.125) / 3200, 6);
  });

  it('reads back what is under a cell when cells touch', () => {
    const { regions } = regionsOf({ width: 1000, gap: 0, padding: 0 });
    expect(regionsApart(regions)).toBe(false);
    expect(regionsApart(regionsOf({ width: 1000, gap: 0.3 }).regions)).toBe(
      true,
    );
    // Joined photos touch at no gap too.
    expect(
      regionsApart(
        regionsOf({ layout: 'join-row', width: 1000, gap: 0 }).regions,
      ),
    ).toBe(false);
  });

  it('skips at most as many cells as a layout has', () => {
    const most = Math.max(
      ...Object.values(LAYOUTS).map(({ cells }) => cells.length),
    );
    expect(most).toBe(MOST_CELLS);
    // A joined line has every photo: this one and the others it may pick.
    const photos = getLayerSpec('collage')?.props.photos as { max?: number };
    expect((photos.max ?? 0) + 1).toBe(MOST_CELLS);
  });
});
