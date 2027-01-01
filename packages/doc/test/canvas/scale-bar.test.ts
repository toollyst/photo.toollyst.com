import { describe, expect, it } from 'vitest';

import { addScaleBar, placedBox, setMeasureScale } from '../../src';
import { roundLength } from '../../src/canvas/scale-bar';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

const bar = (photo: typeof EMPTY, how = {}) => {
  const made = after(photo, addScaleBar(photo, FRAME, how));
  const [shape, text] = ['layer:shape', 'layer:text'].map((kind) =>
    made.steps.find(({ toolId }) => toolId === kind),
  );
  const box = shape && placedBox(shape)?.box;
  return { wide: (box?.width ?? 0) * 1000, says: text?.values.text };
};

describe('a scale bar', () => {
  it('is a round length', () => {
    expect([0.03, 0.9, 1, 3, 7, 99, 200].map(roundLength)).toEqual([
      0.02, 0.5, 1, 2, 5, 50, 200,
    ]);
  });

  it('is as long as the photo’s own scale says', () => {
    const scaled = after(
      EMPTY,
      setMeasureScale(EMPTY, { pixels: 40, length: 10, unit: 'µm' }),
    );
    const { wide, says } = bar(scaled);
    expect(says).toBe('50 µm');
    expect(wide).toBeCloseTo(200);
    expect(bar(scaled, { length: 100 })).toMatchObject({ says: '100 µm' });
    // Longer than the picture: none.
    expect(addScaleBar(scaled, FRAME, { length: 1000 })).toBeNull();
  });

  it('is in the document’s unit, or in pixels, without one', () => {
    expect(bar(EMPTY)).toEqual({ wide: 200, says: '200 px' });
    const print = { ...EMPTY, layout: { units: 'mm' as const, ppi: 254 } };
    expect(bar(print)).toMatchObject({ says: '20 mm' });
  });
});
