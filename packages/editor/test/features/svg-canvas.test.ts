import { MAX_CANVAS } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { svgCanvas } from '../../src/features/open-photo/lib/svg-canvas';

/*
 * An SVG file or a PDF page opens on a canvas its own size, as Illustrator
 * opens it (RT-139: it was shrunk to 4096 px on its long side, silently).
 */

describe('the canvas a drawing opens on', () => {
  it('is the drawing’s own size, however large, up to the largest canvas', () => {
    expect(svgCanvas({ width: 12000, height: 8000 })).toEqual({
      width: 12000,
      height: 8000,
      fitted: null,
    });
    expect(svgCanvas({ width: 1200.4, height: 800.6 })).toEqual({
      width: 1200,
      height: 801,
      fitted: null,
    });
  });

  it('is larger for a small drawing, so its vectors show sharp', () => {
    expect(svgCanvas({ width: 100, height: 50 })).toEqual({
      width: 1000,
      height: 500,
      fitted: null,
    });
  });

  it('says when the drawing is larger than a canvas holds yet', () => {
    const opened = svgCanvas({ width: 40000, height: 10000 });
    expect(opened).toEqual({
      width: MAX_CANVAS,
      height: MAX_CANVAS / 4,
      fitted: { width: 40000, height: 10000 },
    });
  });
});
