import { describe, expect, it } from 'vitest';

import {
  canvasSmaller,
  pdfxPageSmaller,
  printSmaller,
  videoSmaller,
} from '../../src/shared/lib/smaller';

describe('a file smaller than asked says so', () => {
  it('a PDF/X page past 200 inches, its true size and the one drawn', () => {
    // 30,000 px at 72 ppi: a 416.7-inch page.
    const said = pdfxPageSmaller({ width: 30000, height: 10000 }, 72);
    expect(said?.note).toBe(
      'A PDF/X page is at most 200 inches a side, so this 416.7 × 138.9 in page is drawn at 200 × 66.7 in. Its pixels are all there; a plain PDF keeps its size.',
    );
    // Within 200 inches, nothing to say.
    expect(pdfxPageSmaller({ width: 14000, height: 9000 }, 72)).toBeUndefined();
  });

  it('a video, a print and a canvas, with the sizes asked and made', () => {
    expect(
      videoSmaller(
        { width: 16384, height: 9216 },
        { width: 7952, height: 4472 },
      ).note,
    ).toContain('not the 16384 × 9216 px asked');
    expect(printSmaller(600, 182.04, 16384).note).toBe(
      'The pages are at 182 ppi, not the 600 ppi asked: a page is at most 16384 px a side for now, so its paper size is kept.',
    );
    expect(
      canvasSmaller(
        { width: 27000, height: 1200 },
        { width: 16384, height: 1200 },
      ).note,
    ).toBe(
      'The canvas is 16384 × 1200 px, as large as one is for now, not the 27000 × 1200 px asked.',
    );
  });
});
