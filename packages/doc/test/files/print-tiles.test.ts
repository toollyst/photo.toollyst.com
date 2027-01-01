import { describe, expect, it } from 'vitest';

import {
  normalizePrintSettings,
  onPaper,
  type PrintPhoto,
  type PrintSettings,
  printPages,
} from '../../src';

const PHOTO: PrintPhoto = {
  id: 'a',
  size: { width: 600, height: 300 },
  facts: { name: 'a', width: 600, height: 300, today: '2027-01-01' },
};

/** A 3 × 2 inch sheet at 100 ppi, a quarter inch round it, its photo 6 inches wide. */
const sheets = (change: Partial<PrintSettings> = {}) =>
  printPages(
    normalizePrintSettings({
      page: { width: 3, height: 2, unit: 'in' },
      ppi: 100,
      margins: { top: 0.25, right: 0.25, bottom: 0.25, left: 0.25 },
      layout: 'tiles',
      tiles: { width: 6, overlap: 0.25 },
      ...change,
    }),
    [PHOTO],
  );

describe('a photo across sheets', () => {
  it('goes on from one to the next, each over the last by the overlap', () => {
    const pages = sheets();
    // 2.5 in a sheet, 2.25 on to the next: three across 6 in; 1.5, 1.25: three down 3.
    expect(pages).toHaveLength(9);
    const at = (index: number) => {
      const [{ x, y, width, height }] = pages[index].slots;
      return [x, y, width, height].map((v) => Math.round(v));
    };
    expect(at(0)).toEqual([25, 25, 600, 300]);
    expect(at(1)).toEqual([25 - 225, 25, 600, 300]);
    expect(at(5)).toEqual([25 - 450, 25 - 125, 600, 300]);
    expect(at(8)).toEqual([25 - 450, 25 - 250, 600, 300]);
    expect(pages[0]).toMatchObject({ width: 300, height: 200 });
  });

  it('takes no sheet for what a last one holds already, and one where it all fits', () => {
    // 2.5 + 2.25 is 4.75 in; 1.25 + 1.125 on, so two down.
    expect(sheets({ tiles: { width: 4.75, overlap: 0.25 } })).toHaveLength(4);
    expect(sheets({ tiles: { width: 2.5, overlap: 0.25 } })).toHaveLength(1);
    // Sheets that lie all over each other go nowhere.
    expect(sheets({ tiles: { width: 6, overlap: 1.5 } })).toHaveLength(0);
  });

  it('turns the paper where fewer do', () => {
    const tall = { page: { width: 2, height: 3, unit: 'in' as const } };
    expect(sheets(tall)).toHaveLength(10);
    const turned = sheets({ ...tall, rotate: true });
    expect(turned).toHaveLength(9);
    expect(turned[0]).toMatchObject({ width: 300, height: 200 });
    expect(turned[0].points).toEqual({ width: 216, height: 144 });
  });

  it('says where to cut and which is which, and keeps its size on another paper', () => {
    const plain = sheets()[0].steps.length;
    expect(sheets({ guides: 'marks' })[0].steps.length).toBe(plain + 8);
    const words = sheets({ pageNumbers: true })[5].steps.find(
      ({ toolId }) => toolId === 'layer:text',
    );
    expect(words?.values.text).toBe('2–3 (6 / 9)');
    const a4 = onPaper(
      normalizePrintSettings({
        layout: 'tiles',
        tiles: { width: 24, overlap: 1 },
      }),
      { width: 210, height: 297, unit: 'mm' },
    );
    expect(a4.tiles).toEqual({ width: 609.6, overlap: 25.4 });
  });
});
