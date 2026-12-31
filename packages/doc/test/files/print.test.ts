import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PRINT,
  gridOfAll,
  normalizePrintSettings,
  onPaper,
  PAPERS,
  PRINT_TEMPLATES,
  type PrintPhoto,
  type PrintSettings,
  placeInCell,
  printCells,
  printPageSize,
  printPages,
} from '../../src';

const photo = (id: string, width = 600, height = 400): PrintPhoto => ({
  id,
  size: { width, height },
  facts: { name: id, width, height, today: '2026-10-20' },
});

const settings = (change: Partial<PrintSettings>) =>
  normalizePrintSettings(change);

const kinds = (steps: { toolId: string }[]) =>
  steps.map((step) => step.toolId.replace('layer:', ''));

describe('a print’s page', () => {
  it('is the paper at the resolution, kept inside what a canvas holds', () => {
    expect(printPageSize(DEFAULT_PRINT)).toEqual({
      width: 2550,
      height: 3300,
      ppi: 300,
    });
    const huge = settings({ page: { width: 90, height: 60, unit: 'in' } });
    const size = printPageSize(huge);
    expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(16384);
    expect(size.width / size.height).toBeCloseTo(1.5, 2);
    // Lowered, and saying from what: 90 in at 300 ppi is 27,000 px.
    expect(size.asked).toBe(300);
    expect(size.ppi).toBeCloseTo(16384 / 90, 6);
    expect(printPageSize(DEFAULT_PRINT).asked).toBeUndefined();
    // Every page of the print says it too, so the file can.
    const [page] = printPages(huge, [photo('a')]);
    expect(page.askedPpi).toBe(300);
    expect(printPages(DEFAULT_PRINT, [photo('a')])[0].askedPpi).toBeUndefined();
  });

  it('splits the room inside the margins into a grid of cells', () => {
    const cells = printCells(
      settings({ rows: 2, columns: 2, spacing: { x: 0.5, y: 1 } }),
    );
    expect(cells).toHaveLength(4);
    // 7.5 in across less 0.5 between, halved: 3.5 in; 10 in down less 1: 4.5 in.
    expect(cells[0]).toEqual({ x: 150, y: 150, width: 1050, height: 1350 });
    expect(cells[3].x).toBeCloseTo(150 + 1050 + 150);
    expect(cells[3].y).toBeCloseTo(150 + 1350 + 300);
  });

  it('takes cells of their own, from inside the margins', () => {
    const cells = printCells(
      settings({
        layout: 'cells',
        cells: [{ x: 1, y: 2, width: 3, height: 4 }],
        page: { width: 20, height: 25, unit: 'cm' },
        margins: { top: 1, right: 1, bottom: 1, left: 1 },
        ppi: 254,
      }),
    );
    // 254 ppi is 100 px a cm.
    expect(cells[0].x).toBeCloseTo(200);
    expect(cells[0].y).toBeCloseTo(300);
    expect(cells[0].width).toBeCloseTo(300);
  });
});

describe('a photo in its cell', () => {
  const cell = { x: 0, y: 0, width: 400, height: 600 };

  it('fits whole, or fills the cell', () => {
    expect(
      placeInCell(
        cell,
        { width: 600, height: 400 },
        { fit: 'fit', rotate: false },
      ),
    ).toEqual({
      box: {
        x: 0,
        y: 166.66666666666666,
        width: 400,
        height: 266.6666666666667,
      },
      turned: false,
    });
    expect(
      placeInCell(
        cell,
        { width: 600, height: 400 },
        { fit: 'fill', rotate: false },
      ).box,
    ).toEqual(cell);
  });

  it('turns a quarter when that fits the cell better', () => {
    const { box, turned } = placeInCell(
      cell,
      { width: 600, height: 400 },
      { fit: 'fit', rotate: true },
    );
    expect(turned).toBe(true);
    // Turned, it is 400 across and 600 down: the whole cell.
    expect(box).toEqual(cell);
    expect(
      placeInCell(
        cell,
        { width: 400, height: 600 },
        { fit: 'fit', rotate: true },
      ).turned,
    ).toBe(false);
  });
});

describe('printPages', () => {
  it('fills each page’s cells with the next photos, a page more as needed', () => {
    const photos = ['a', 'b', 'c', 'd', 'e'].map((id) => photo(id));
    const pages = printPages(settings({ rows: 2, columns: 2 }), photos);
    expect(pages).toHaveLength(2);
    expect(pages[0].slots.map((slot) => slot.photo)).toEqual([0, 1, 2, 3]);
    expect(pages[1].slots.map((slot) => slot.photo)).toEqual([4]);
    expect(kinds(pages[1].steps)).toEqual(['image', 'encode']);
    expect(pages[0].steps[0].values).toMatchObject({
      photos: ['a'],
      fit: 'stretch',
    });
    expect(pages[0].points).toEqual({ width: 612, height: 792 });
  });

  it('repeats one photo in every cell, a page a photo', () => {
    const [template] = PRINT_TEMPLATES.filter(
      (each) => each.name === 'Picture package',
    );
    const pages = printPages(template.settings, [photo('a'), photo('b')]);
    expect(pages).toHaveLength(2);
    const cells = template.settings.cells.length;
    expect(pages[1].slots).toHaveLength(cells);
    expect(new Set(pages[1].slots.map((slot) => slot.photo))).toEqual(
      new Set([1]),
    );
    // Cut marks round the cells, each photo filling its cell.
    expect(
      kinds(pages[0].steps).filter((kind) => kind === 'shape').length,
    ).toBe(cells * 8);
    expect(pages[0].steps[0].values.fit).toBe('cover');
  });

  it('says what a photo is right under it, not at the foot of a tall cell', () => {
    const settings = normalizePrintSettings({
      page: { width: 4, height: 12, unit: 'in' },
      ppi: 100,
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
      caption: { text: '{name}', size: 9, color: '#000000' },
    });
    const [page] = printPages(settings, [photo('wide', 600, 400)]);
    const [slot] = page.slots;
    const [{ values }] = page.steps.filter(
      ({ toolId }) => toolId === 'layer:text',
    );
    const { y } = values.placement as { y: number };
    expect(y * page.height).toBeCloseTo(slot.y + slot.height, 0);
    expect(slot.y + slot.height).toBeLessThan(800);
  });

  it('puts a border, a caption, the plate, page numbers and sharpening on', () => {
    const pages = printPages(
      settings({
        border: { width: 2, color: '#112233' },
        caption: { text: '{n}. {name}', size: 9, color: '#000000' },
        plate: {
          text: 'Studio',
          size: 14,
          color: '#333333',
          anchor: 'top',
          font: 'g:Cormorant Garamond',
          italic: true,
          tracking: 20,
        },
        pageNumbers: true,
        sharpen: { for: 'glossy', amount: 'standard' },
      }),
      [photo('beach')],
    );
    const [page] = pages;
    expect(kinds(page.steps)).toEqual([
      'image',
      'shape',
      'shape',
      'shape',
      'shape',
      'text',
      'text',
      'text',
      'sharpen',
      'encode',
    ]);
    const texts = page.steps
      .filter((step) => step.toolId === 'layer:text')
      .map((step) => step.values.text);
    expect(texts).toEqual(['1. beach', 'Studio', '1 / 1']);
    // Set in its own type; the caption left out is the plain sans.
    expect(
      page.steps.find((step) => step.values.text === 'Studio')?.values,
    ).toMatchObject({
      font: 'g:Cormorant Garamond',
      weight: 400,
      italic: true,
      letterSpacing: 20,
    });
    expect(
      page.steps.find((step) => step.values.text === '1. beach')?.values,
    ).toMatchObject({ font: 'sans', italic: false, letterSpacing: 0 });
    // 9 pt at 300 ppi is 37.5 px: a share of the page's shorter side.
    expect(
      page.steps.find((step) => step.values.text === '1. beach')?.values.size,
    ).toBeCloseTo((37.5 * 100) / 2550, 3);
    // The caption's band comes out of the cell: the photo is above it.
    const [slot] = page.slots;
    expect(slot.y + slot.height).toBeLessThanOrEqual(150 + 3000 - 56);
  });

  it('turns a photo’s layer about the middle of its place', () => {
    const [page] = printPages(settings({ rotate: true }), [photo('wide')]);
    const placement = page.steps[0].values.placement as Record<string, number>;
    expect(placement.rotation).toBe(90);
    // Its own box is the other way round: wide across the page's height.
    expect(placement.width * page.width).toBeCloseTo(page.slots[0].height, 3);
  });

  it('brightens the photos alone for the print (Print Adjustment)', () => {
    const [page] = printPages(
      settings({ adjust: { brightness: 20, contrast: 10 } }),
      [photo('a')],
    );
    expect(kinds(page.steps)).toEqual(['image', 'adjust', 'encode']);
    const [slot] = page.slots;
    expect(page.steps[1].values).toMatchObject({
      brightness: 20,
      contrast: 10,
      mask: 'rect',
      maskFeather: 0,
      maskArea: {
        x: slot.x / page.width,
        y: slot.y / page.height,
        width: slot.width / page.width,
        height: slot.height / page.height,
      },
    });
    expect(
      normalizePrintSettings({ adjust: { brightness: 300 } }).adjust,
    ).toEqual({ brightness: 100, contrast: 0 });
  });

  it('makes nothing of no photos or no room', () => {
    expect(printPages(DEFAULT_PRINT, [])).toEqual([]);
    expect(
      printPages(
        settings({ margins: { top: 6, right: 0.5, bottom: 6, left: 0.5 } }),
        [photo('a')],
      ),
    ).toEqual([]);
  });
});

describe('normalizePrintSettings', () => {
  it('keeps numbers in range and falls back on what it can’t read', () => {
    const made = normalizePrintSettings({
      rows: 0,
      ppi: 5,
      fit: 'stretch',
      caption: { text: '   ' },
      border: { width: 3 },
      plate: { text: 'Me', anchor: 'nowhere' },
    });
    expect(made.rows).toBe(1);
    expect(made.ppi).toBe(36);
    expect(made.fit).toBe('fit');
    expect(made.caption).toBeNull();
    expect(made.border).toEqual({ width: 3, color: '#000000' });
    expect(made.plate?.anchor).toBe('bottom');
    expect(normalizePrintSettings({ border: null }, made).border).toBeNull();
  });
});

describe('a contact sheet', () => {
  const sizes = [
    { width: 6000, height: 4000 },
    { width: 4000, height: 6000 },
    { width: 3000, height: 3000 },
    { width: 9000, height: 2000 },
  ];

  it('takes every photo on one page, none over another or off the paper', () => {
    for (const paper of ['A4', '4×6', 'Tabloid'] as const) {
      for (const count of [1, 2, 3, 7, 24, 100, 200]) {
        const photos = Array.from({ length: count }, (_, i) => ({
          id: `p${i}`,
          size: sizes[count % 3 ? i % 4 : 0],
          facts: {
            name: `p${i}`,
            width: 1,
            height: 1,
            today: '2026-12-28',
          },
        }));
        const settings = normalizePrintSettings({
          page: PAPERS[paper],
          layout: 'all',
          ppi: 200,
          margins: { top: 5, right: 5, bottom: 5, left: 5 },
          spacing: { x: 1, y: 1 },
          ...(paper === 'A4'
            ? {}
            : {
                margins: { top: 0.2, right: 0.2, bottom: 0.2, left: 0.2 },
                spacing: { x: 0.03, y: 0.03 },
              }),
        });
        const pages = printPages(settings, photos);
        expect(pages, `${count} on ${paper}`).toHaveLength(1);
        const [page] = pages;
        expect(page.slots).toHaveLength(count);
        const inside = 0.19 * 200;
        for (const [i, a] of page.slots.entries()) {
          expect(a.x).toBeGreaterThanOrEqual(inside - 1);
          expect(a.x + a.width).toBeLessThanOrEqual(page.width - inside + 1);
          expect(a.y + a.height).toBeLessThanOrEqual(page.height - inside + 1);
          expect(Math.min(a.width, a.height)).toBeGreaterThan(5);
          for (const b of page.slots.slice(i + 1)) {
            const apart =
              a.x + a.width <= b.x ||
              b.x + b.width <= a.x ||
              a.y + a.height <= b.y ||
              b.y + b.height <= a.y;
            expect(apart).toBe(true);
          }
        }
      }
    }
  });

  it('chooses the rows and columns that show the photos largest', () => {
    const wide = Array.from({ length: 6 }, () => ({ size: sizes[0] }));
    const how = { fit: 'fit', rotate: false } as const;
    // Six 3:2 photos on an upright page: two across, three down.
    expect(
      gridOfAll(wide, { width: 800, height: 1100 }, { x: 10, y: 10 }, 0, how),
    ).toEqual({ rows: 3, columns: 2 });
    // On a very wide one, all in a row.
    expect(
      gridOfAll(wide, { width: 9000, height: 900 }, { x: 10, y: 10 }, 0, how),
    ).toEqual({ rows: 1, columns: 6 });
  });
});

describe('another paper', () => {
  it('keeps lengths as they were, and fits cells of their own in it', () => {
    const letter = normalizePrintSettings({
      layout: 'cells',
      cells: [{ x: 0, y: 0, width: 7.5, height: 5 }],
    });
    const a4 = onPaper(letter, PAPERS.A4);
    expect(a4.page).toEqual(PAPERS.A4);
    expect(a4.margins.left).toBeCloseTo(12.7, 3);
    const [cell] = printCells(a4);
    const page = printPageSize(a4);
    expect(cell.x + cell.width).toBeLessThanOrEqual(page.width);
    expect(cell.width / cell.height).toBeCloseTo(1.5, 2);
    // As wide as the room between the margins.
    expect(cell.width / page.width).toBeCloseTo((210 - 25.4) / 210, 2);
  });
});
