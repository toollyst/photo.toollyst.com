import { describe, expect, it } from 'vitest';

import {
  artboardPieces,
  artboardsExtent,
  gridPieces,
  piecesOf,
} from '../../../src/core/pixels/pieces';
import { pdfPlacement, pdfSources } from '../../../src/render/export/pdf';
import { normalizeValue, prop } from '../../../src/schema';

const FRONT = { name: 'Front', x: 0, y: 0, width: 1050, height: 600 };
const BACK = { name: 'Back', x: 1150, y: 0, width: 1050, height: 600 };

describe('pieces', () => {
  it('cuts a grid in reading order, edges on whole pixels', () => {
    const pieces = gridPieces({ width: 100, height: 50 }, 3, 2);
    expect(pieces).toHaveLength(6);
    expect(pieces[0]).toEqual({ x: 0, y: 0, width: 33, height: 25 });
    expect(pieces[1]).toEqual({ x: 33, y: 0, width: 34, height: 25 });
    expect(pieces[5]).toEqual({ x: 67, y: 25, width: 33, height: 25 });
    expect(pieces.reduce((sum, p) => sum + p.width * p.height, 0)).toBe(5000);
  });

  it('keeps artboards as named pieces, scaled for a preview', () => {
    expect(artboardPieces([FRONT, BACK])).toEqual([FRONT, BACK]);
    expect(artboardPieces([BACK], 0.5)).toEqual([
      { name: 'Back', x: 575, y: 0, width: 525, height: 300 },
    ]);
  });

  it('lets artboards win over a split, and saves one file with neither', () => {
    const size = { width: 2200, height: 600 };
    const split = { columns: 2, rows: 1 };
    expect(piecesOf(size, { artboards: [FRONT], split })).toEqual([FRONT]);
    expect(piecesOf(size, { artboards: [], split })).toHaveLength(2);
    expect(piecesOf(size, { artboards: null, split: null })).toEqual([]);
    expect(
      piecesOf(size, { artboards: null, split: { columns: 1, rows: 1 } }),
    ).toEqual([]);
  });

  it('measures how far the artboards reach', () => {
    expect(artboardsExtent([FRONT, BACK])).toEqual({
      width: 2200,
      height: 600,
    });
    expect(artboardsExtent([])).toBeNull();
  });

  it('makes a PDF page of each artboard, then of the other photos', () => {
    expect(pdfSources({ photos: ['b'] }, [FRONT, BACK])).toEqual([
      { piece: FRONT },
      { piece: BACK },
      { photoId: 'b' },
    ]);
    expect(pdfSources({ photos: [] }, [])).toEqual([{ piece: null }]);
  });

  it("makes a page the same as the photo at the document's resolution", () => {
    const fit = {
      photos: [],
      size: 'fit',
      orientation: 'auto',
      margin: 'none',
      quality: 85,
    };
    // 3000 px at 300 ppi is 10 inches: 720 points.
    expect(pdfPlacement(3000, 1500, { ...fit, ppi: 300 })).toMatchObject({
      pageWidth: 720,
      pageHeight: 360,
    });
    // None: as screens show it, 96 px an inch.
    expect(pdfPlacement(960, 480, fit)).toMatchObject({
      pageWidth: 720,
      pageHeight: 360,
    });
  });
});

describe('artboards prop', () => {
  const spec = prop.artboards({ label: 'Artboards', default: [], max: 2 });

  it('rounds, names and bounds what it is given', () => {
    expect(
      normalizeValue(spec, [
        { name: '  Front ', x: 0.4, y: -2.6, width: 1049.6, height: 0 },
        { x: 10, y: 10, width: 10, height: 10 },
        { name: 'Third', x: 0, y: 0, width: 1, height: 1 },
      ]),
    ).toEqual([
      { name: 'Front', x: 0, y: -3, width: 1050, height: 1 },
      { name: 'Artboard 2', x: 10, y: 10, width: 10, height: 10 },
    ]);
    expect(normalizeValue(spec, [{ name: 'No size' }, 'nope'])).toEqual([]);
    expect(normalizeValue(spec, 'nope')).toEqual([]);
  });
});
