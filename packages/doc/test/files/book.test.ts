import { describe, expect, it } from 'vitest';

import {
  BOOK_LAYOUTS,
  bookPages,
  DEFAULT_BOOK,
  isCutNear,
  normalizeBookSettings,
  type PrintPhoto,
} from '../../src';

const photo = (id: string, width = 600, height = 400): PrintPhoto => ({
  id,
  size: { width, height },
  facts: { name: id, width, height, today: '2026-10-20' },
});

const photos = (count: number) =>
  Array.from({ length: count }, (_, i) => photo(`p${i + 1}`));

const kinds = (steps: { toolId: string }[]) =>
  steps.map((step) => step.toolId.replace('layer:', ''));

describe('a book’s pages', () => {
  it('takes the layouts in turn, each as many photos as it has cells', () => {
    const settings = normalizeBookSettings({
      size: 'small-square',
      ppi: 100,
      layouts: ['one', 'two-across', 'four'],
      pageNumbers: false,
    });
    const pages = bookPages(settings, photos(9));
    // 1 + 2 + 4, then 1 + 1 left on a "two-across".
    expect(pages.map((page) => page.slots.map((slot) => slot.photo))).toEqual([
      [0],
      [1, 2],
      [3, 4, 5, 6],
      [7],
      [8],
    ]);
    expect(pages[0]).toMatchObject({ width: 700, height: 700 });
    // Inside half-inch margins.
    expect(pages[0].slots[0].x).toBeGreaterThanOrEqual(50);
  });

  it('starts with a cover: the first photo out to the edges, the title over it', () => {
    const settings = normalizeBookSettings({
      size: 'standard-landscape',
      ppi: 50,
      cover: { title: 'Summer {date}', color: '#ffffff' },
      layouts: ['one'],
      pageNumbers: true,
    });
    const pages = bookPages(settings, photos(3));
    expect(pages).toHaveLength(3);
    const [cover, first] = pages;
    expect(cover.slots[0]).toMatchObject({
      x: 0,
      y: 0,
      width: 500,
      height: 400,
    });
    expect(kinds(cover.steps)).toEqual(['image', 'text', 'encode']);
    expect(cover.steps[1].values.text).toBe('Summer 2026-10-20');
    // Numbered from the first page after the cover.
    expect(kinds(first.steps)).toEqual(['image', 'text', 'encode']);
    expect(first.steps[1].values.text).toBe('1');
    expect(pages[2].steps[1].values.text).toBe('2');
    expect(first.slots[0].photo).toBe(1);
  });

  it('leaves the number out where a photo has the whole page', () => {
    const settings = normalizeBookSettings({
      layouts: ['full', 'one'],
      pageNumbers: true,
    });
    const said = bookPages(settings, photos(4)).map((page) =>
      page.steps
        .filter(({ toolId }) => toolId === 'layer:text')
        .map(({ values }) => values.text),
    );
    expect(said).toEqual([[], ['2'], [], ['4']]);
  });

  it('ends on a page with no cell left empty, unless its layout was chosen', () => {
    const given = { layouts: ['six'], pageNumbers: false };
    const last = (settings: object, count: number) =>
      bookPages(normalizeBookSettings(settings), photos(count)).at(-1)?.slots;
    // Two left: beside each other, as the layout for two has them.
    const two = last(given, 8) ?? [];
    expect(two.map(({ photo }) => photo)).toEqual([6, 7]);
    expect(two[0].y).toBe(two[1].y);
    expect(two[0].width).toBeGreaterThan(1000);
    // Five: no layout for them, so six.
    expect(last(given, 5)).toHaveLength(5);
    // Chosen as six, it stays.
    const [chosen] = last({ ...given, chosen: { 1: 'six' } }, 8) ?? [];
    expect(chosen.height).toBeLessThan(two[0].height);
  });

  it('puts a caption under each photo, but not on a full bleed', () => {
    const settings = normalizeBookSettings({
      ppi: 50,
      layouts: ['two-down', 'full'],
      caption: { text: '{name}', size: 10, color: '#333333' },
      pageNumbers: false,
    });
    const [two, full] = bookPages(settings, photos(3));
    expect(kinds(two.steps)).toEqual([
      'image',
      'text',
      'image',
      'text',
      'encode',
    ]);
    expect(kinds(full.steps)).toEqual(['image', 'encode']);
  });

  it('keeps what it is given in range, and its layouts real', () => {
    expect(normalizeBookSettings(DEFAULT_BOOK)).toEqual(DEFAULT_BOOK);
    const odd = normalizeBookSettings({
      size: { width: 5, height: 7, unit: 'in' },
      layouts: ['nope', 'six'],
      margin: 99,
      ppi: 5,
    });
    expect(odd.size).toEqual({ width: 5, height: 7, unit: 'in' });
    expect(odd.layouts).toEqual(['six']);
    expect(odd.margin).toBe(10);
    expect(odd.ppi).toBe(36);
    expect(normalizeBookSettings({ layouts: [] }).layouts).toEqual(['one']);
    expect(BOOK_LAYOUTS.every((layout) => layout.cells.length > 0)).toBe(true);
    expect(bookPages(DEFAULT_BOOK, [])).toEqual([]);
  });
});

describe('a book’s spreads, words and backdrop', () => {
  it('lays a spread across two facing pages, half on each', () => {
    const settings = normalizeBookSettings({
      size: 'small-square',
      ppi: 100,
      layouts: ['spread', 'one'],
      pageNumbers: false,
    });
    const pages = bookPages(settings, photos(2));
    expect(pages).toHaveLength(3);
    const [left, right] = pages;
    expect(left.slots[0]).toMatchObject({ x: 0, width: 1400, photo: 0 });
    expect(right.slots[0]).toMatchObject({ x: -700, width: 1400, photo: 0 });
    expect(pages[2].slots[0].photo).toBe(1);
    // The image covers its box, twice the page across.
    const image = left.steps.find((step) => step.toolId === 'layer:image');
    expect(image?.values.fit).toBe('cover');
  });

  it('puts words on the pages given and a faded photo behind each but the cover', () => {
    const settings = normalizeBookSettings({
      size: 'small-square',
      ppi: 100,
      cover: { title: 'Ours', color: '#ffffff' },
      layouts: ['one'],
      pageNumbers: false,
      texts: [
        { page: 2, text: 'By the sea: {name}', position: 'top', align: 'left' },
        { page: 9, text: 'No such page' },
        { text: 'No page' },
      ],
      backdrop: { photo: 'paper', opacity: 15 },
    });
    expect(settings.texts).toHaveLength(2);
    const pages = bookPages(settings, photos(3));
    expect(pages).toHaveLength(3);
    const [cover, one, two] = pages;
    expect(
      cover.steps.some(
        (step) => JSON.stringify(step.values.photos) === '["paper"]',
      ),
    ).toBe(false);
    // Behind everything on the pages after the cover.
    expect(one.steps[0]).toMatchObject({
      toolId: 'layer:image',
      values: { photos: ['paper'], opacity: 15, fit: 'cover' },
    });
    const text = two.steps.find((step) => step.toolId === 'layer:text');
    expect(text?.values).toMatchObject({
      text: 'By the sea: p3',
      align: 'left',
    });
    expect(one.steps.some((step) => step.toolId === 'layer:text')).toBe(false);
    // Before the page is encoded.
    expect(kinds(two.steps).at(-1)).toBe('encode');
  });

  it('sets the cover’s title in a type of its own, where it is put, and words under it', () => {
    const settings = normalizeBookSettings({
      size: 'small-square',
      ppi: 100,
      margin: 0.5,
      cover: {
        title: 'Weddings',
        color: '#3a2a22',
        font: 'g:Cormorant Garamond',
        weight: 450,
        italic: true,
        tracking: 12,
        size: 30,
        at: 0.1,
        align: 'left',
      },
      layouts: ['one'],
      pageNumbers: false,
      texts: [{ page: 0, text: 'JUNO PARK', position: 'bottom', tracking: 40 }],
    });
    expect(settings.cover).toMatchObject({ weight: 500, at: 0.1 });
    const [cover, page] = bookPages(settings, photos(2));
    const [title, under] = cover.steps.filter(
      (step) => step.toolId === 'layer:text',
    );
    expect(title.values).toMatchObject({
      text: 'Weddings',
      font: 'g:Cormorant Garamond',
      weight: 500,
      italic: true,
      letterSpacing: 12,
      color: '#3a2a22',
      align: 'left',
    });
    // 30 points at 100 ppi on a 700 px page: 41.7 px, 6% of it.
    expect(Number(title.values.size)).toBeCloseTo(
      ((30 / 72) * 100 * 100) / 700,
    );
    // Inside the margin (50 px), a tenth of the way down.
    expect(title.values.placement).toMatchObject({ x: 50 / 700, y: 0.1 });
    // Page 0 is the cover; the pages after it keep theirs.
    expect(under.values).toMatchObject({
      text: 'JUNO PARK',
      letterSpacing: 40,
    });
    expect(page.steps.some((step) => step.toolId === 'layer:text')).toBe(false);
    // Left out: the plain sans, a tenth of the page, where it always was.
    const plain = normalizeBookSettings({ cover: { title: 'Ours' } }).cover;
    expect(plain).toEqual({
      title: 'Ours',
      color: '#ffffff',
      at: 0.62,
      align: 'center',
    });
  });

  it('puts page text at the top, the middle or the foot of the page, as tall as its lines', () => {
    const settings = normalizeBookSettings({
      size: 'small-square',
      ppi: 100,
      margin: 0.5,
      layouts: ['one'],
      pageNumbers: false,
      texts: (['top', 'middle', 'bottom'] as const).map((position) => ({
        page: 1,
        text: position === 'middle' ? 'Two\nlines' : position,
        position,
        size: 18,
      })),
    });
    const [page] = bookPages(settings, photos(1));
    const boxes = page.steps
      .filter((step) => step.toolId === 'layer:text')
      .map((step) => step.values.placement as Record<string, number>);
    // 18 pt at 100 ppi: 25 px a line, 37.5 with its leading, of 700.
    const line = 37.5 / 700;
    const margin = 50 / 700;
    const [top, middle, bottom] = boxes;
    expect(top.y).toBeCloseTo(margin);
    expect(top.height).toBeCloseTo(line);
    expect(middle.height).toBeCloseTo(2 * line);
    expect(middle.y + middle.height / 2).toBeCloseTo(0.5);
    expect(bottom.y + bottom.height).toBeCloseTo(1 - margin);
  });

  it('reads none of either when not given', () => {
    expect(DEFAULT_BOOK.texts).toEqual([]);
    expect(normalizeBookSettings({}).backdrop).toBeNull();
    expect(BOOK_LAYOUTS.some((layout) => layout.name === 'spread')).toBe(true);
  });
});

describe('a book for a printer', () => {
  it('is larger by its bleed, says where it is cut, and keeps its words off the cut', () => {
    const settings = normalizeBookSettings({
      size: { width: 200, height: 150, unit: 'mm' },
      ppi: 254,
      margin: 12,
      bleed: 3,
      safe: 5,
      layouts: ['full', 'one'],
    });
    const [full, one] = bookPages(settings, photos(2));
    // 206 × 156 mm at 10 pixels a millimeter.
    expect(full).toMatchObject({ width: 2060, height: 1560 });
    const mm = 72 / 25.4;
    expect(full.trim?.x).toBeCloseTo(3 * mm, 6);
    expect(full.trim?.width).toBeCloseTo(200 * mm, 6);
    expect(full.points.width).toBeCloseTo(206 * mm, 6);
    // Out to the paper's edge; the other inside its margins from the cut.
    expect(full.slots[0]).toMatchObject({ x: 0, y: 0, width: 2060 });
    expect(one.slots[0].x).toBe(150);
    expect(isCutNear(settings, one)).toBe(false);
    // Page numbers in a margin that is nothing but what may be cut.
    const near = normalizeBookSettings({ margin: 4 }, settings);
    expect(isCutNear(near, bookPages(near, photos(2))[1])).toBe(true);
  });

  it('keeps its lengths as they were in another unit', () => {
    const settings = normalizeBookSettings({
      size: { width: 200, height: 200, unit: 'mm' },
    });
    expect(settings.margin).toBeCloseTo(12.7, 5);
    expect(settings.safe).toBeCloseTo(6.35, 5);
  });

  it('gives more margin where it is bound: left on page 1, right on page 2', () => {
    const settings = normalizeBookSettings({
      size: { width: 10, height: 10, unit: 'in' },
      ppi: 100,
      margin: 1,
      binding: 0.5,
      layouts: ['one'],
      fit: 'fill',
      cover: { title: '' },
    });
    const pages = bookPages(settings, photos(3));
    expect(pages[1].slots[0]).toMatchObject({ x: 150, width: 750 });
    expect(pages[2].slots[0]).toMatchObject({ x: 100, width: 750 });
  });

  it('takes a layout chosen for one opening, every photo still once', () => {
    const settings = normalizeBookSettings({
      layouts: ['one'],
      chosen: { 1: 'three', 2: 'spread', 9: 'nothing like it' },
    });
    expect(settings.chosen).toEqual({ 1: 'three', 2: 'spread' });
    const pages = bookPages(settings, photos(7));
    expect(
      pages.map(({ opening, slots }) => [opening, slots.map((s) => s.photo)]),
    ).toEqual([
      [0, [0]],
      [1, [1, 2, 3]],
      [2, [4]],
      [2, [4]],
      [3, [5]],
      [4, [6]],
    ]);
  });

  it('meets at the fold: the two halves of a spread are one photo', () => {
    const settings = normalizeBookSettings({
      size: { width: 10, height: 8, unit: 'in' },
      ppi: 100,
      bleed: 0.25,
      layouts: ['spread'],
    });
    const [left, right] = bookPages(settings, photos(1));
    // The photo from the left page's outer edge to the right page's: 20.5 in.
    expect(left.slots[0]).toMatchObject({ x: 0, width: 2050 });
    expect(right.slots[0]).toMatchObject({ x: -1000, width: 2050 });
  });
});
