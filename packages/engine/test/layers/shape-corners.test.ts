import { describe, expect, it } from 'vitest';

import { getLayerSpec } from '../../src/layers';
import { layerSchema } from '../../src/layers/define';
import { shapeCorners } from '../../src/layers/shape/geometry';
import type { shape } from '../../src/layers/shape/spec';
import { shapePath } from '../../src/layers/shape/to-path';
import { normalizeProps, type PropsOf } from '../../src/schema';

const BOX = { width: 300, height: 200 };
const propsOf = (values: Record<string, unknown>) => {
  const spec = getLayerSpec('shape');
  if (!spec) throw new Error('no shape');
  return normalizeProps(layerSchema(spec), values) as unknown as PropsOf<
    typeof shape.props
  >;
};

/** How many of the outline's points are on the circle a corner says its rounding is of. */
function onIts(values: Record<string, unknown>, index: number) {
  const props = propsOf(values);
  const { at, inward, reach, round } = shapeCorners(props, BOX)[index];
  const radius = (round / 100) * 200;
  const middle = {
    x: at.x + inward.x * reach * radius,
    y: at.y + inward.y * reach * radius,
  };
  return shapePath(props, BOX)
    .flatMap(({ points }) => points)
    .filter(
      ({ x, y }) =>
        Math.abs(Math.hypot(x * 300 - middle.x, y * 200 - middle.y) - radius) <
        0.05,
    ).length;
}

describe('the corners of a shape', () => {
  it('say where the middle of their rounding is', () => {
    for (let i = 0; i < 4; i++) {
      expect(onIts({ shape: 'rect', radius: 20 }, i)).toBeGreaterThan(1);
    }
    const own = {
      shape: 'rect',
      corners: 'each',
      radiusTopRight: 30,
      radiusBottomLeft: 12,
    };
    expect(onIts(own, 1)).toBeGreaterThan(1);
    expect(onIts(own, 3)).toBeGreaterThan(1);
    const pointed = { points: 6, depth: 40, radius: 8 };
    expect(onIts({ shape: 'polygon', ...pointed }, 0)).toBeGreaterThan(1);
    expect(onIts({ shape: 'star', ...pointed }, 0)).toBeGreaterThan(1);
  });

  it('are rounded together, or one alone with the others as they are', () => {
    const [, right] = shapeCorners(propsOf({ shape: 'rect', radius: 10 }), BOX);
    expect(right.all(25)).toEqual({ radius: 25 });
    expect(right.alone?.(25)).toEqual({
      corners: 'each',
      radiusTopLeft: 10,
      radiusTopRight: 25,
      radiusBottomRight: 10,
      radiusBottomLeft: 10,
    });
    const [left] = shapeCorners(
      propsOf({ shape: 'rect', corners: 'each', radiusTopLeft: 5 }),
      BOX,
    );
    expect(left.round).toBe(5);
    expect(left.all(9)).toEqual({ corners: 'each', radiusTopLeft: 9 });
  });

  it('are none of what has none', () => {
    for (const kind of ['ellipse', 'line', 'arrow']) {
      expect(shapeCorners(propsOf({ shape: kind }), BOX), kind).toEqual([]);
    }
  });
});
