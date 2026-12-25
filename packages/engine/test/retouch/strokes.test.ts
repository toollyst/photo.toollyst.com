import { describe, expect, it } from 'vitest';
import { strokeBounds, strokeShift } from '../../src/retouch/strokes';
import { normalizeValue, prop } from '../../src/schema';

describe('retouching strokes', () => {
  it('reach as far as the brush, in pixels of the picture', () => {
    // A 10% brush on a 200 × 100 picture is 10 px across.
    const stroke = { erase: false, size: 10, points: [0.5, 0.5] };
    expect(strokeBounds(stroke, 200, 100)).toEqual({
      x: 94,
      y: 44,
      width: 12,
      height: 12,
    });
    // A soft edge reaches further.
    const soft = strokeBounds({ ...stroke, soft: 100 }, 200, 100);
    expect(soft.width).toBeGreaterThan(20);
  });

  it('copy from their source at the offset of their first point, in whole pixels', () => {
    const stroke = {
      erase: false,
      size: 5,
      points: [0.5, 0.5, 0.6, 0.5],
      from: { x: 0.25, y: 0.5 },
    };
    expect(strokeShift(stroke, 400, 300)).toEqual({ dx: -100, dy: 0 });
    expect(strokeShift({ ...stroke, from: undefined }, 400, 300)).toBeNull();
  });

  it('keep their source when stored, and drop one that is not a point', () => {
    const spec = prop.strokes({ label: 'Strokes', default: [] });
    const [kept, dropped] = normalizeValue(spec, [
      { size: 4, points: [0.1, 0.2], from: { x: 0.3, y: 0.4000001 } },
      { size: 4, points: [0.1, 0.2], from: { x: 'left' } },
    ]) as { from?: unknown }[];
    expect(kept.from).toEqual({ x: 0.3, y: 0.4 });
    expect(dropped).not.toHaveProperty('from');
  });
});
