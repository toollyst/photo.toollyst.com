import { describe, expect, it } from 'vitest';

import {
  addCountGroup,
  addDataSet,
  addGuides,
  addSlice,
  BOOK_LAYOUTS,
  blendSteps,
  bookPages,
  broaderKeywords,
  DEFAULT_SLIDESHOW,
  DEFAULT_WEB_GALLERY,
  dataSetOf,
  defineVariable,
  developPresetOf,
  fittedToMusic,
  type GalleryPhoto,
  importDataSets,
  keywordPath,
  normalizeBookSettings,
  normalizeExportSettings,
  normalizePrintSettings,
  normalizeSlideshowSettings,
  normalizeWebGallerySettings,
  type PhotoDocument,
  type PrintPhoto,
  printPages,
  readActions,
  readCollections,
  readDevelopPreset,
  readKeywordList,
  readLibrary,
  readMetadataPreset,
  readPeople,
  readTrack,
  recordCommands,
  renameGroup,
  saveToLibrary,
  selectArea,
  setKeyword,
  setSliceScales,
  sliceScalesOf,
  slicesFromGuides,
  slicesOf,
  slideshowSlides,
  takeSnapshot,
  uniqueKeywords,
  webGalleryExports,
  webGalleryPages,
} from '../src';
import { after, EMPTY, layered } from './fixtures';
import { fastestOf, tenfoldBound } from './timing';

/*
 * Photoshop, Illustrator and Lightroom are the floor (AGENTS.md, RT-139):
 * none of these counts has a limit there, so none has one here; memory is
 * the limit. Each is tried past the cap it had, and where it grows with
 * the count, ten times the count may take about ten times as long.
 */

const FRAME = { width: 10_000, height: 10_000 };

const printPhoto = (n: number): PrintPhoto => ({
  id: `p${n}`,
  size: { width: 600, height: 400 },
  facts: { name: `p${n}`, width: 600, height: 400, today: '2026-10-24' },
});
const printPhotos = (count: number) =>
  Array.from({ length: count }, (_, n) => printPhoto(n));

describe('slices (Photoshop: no count limit; was 100)', () => {
  it('keeps every slice added, past 100', () => {
    let photo = EMPTY;
    for (let i = 0; i < 150; i++) {
      photo = after(
        photo,
        addSlice(photo, { box: { x: i, y: 0, width: 1, height: 1 } }),
      );
    }
    expect(slicesOf(photo)).toHaveLength(150);
    expect(slicesOf(photo).at(-1)?.name).toBe('Slice 150');
  }, 120_000);

  it('makes a slice of every cell the guides cut, in time with the cells', async () => {
    const grid = (n: number) => {
      const guides = Array.from({ length: n - 1 }, (_, i) => [
        { axis: 'x' as const, at: ((i + 1) * FRAME.width) / n },
        { axis: 'y' as const, at: ((i + 1) * FRAME.height) / n },
      ]).flat();
      return after(EMPTY, addGuides(EMPTY, guides));
    };
    const small = grid(32);
    const large = grid(100);
    const made = slicesFromGuides(large, FRAME);
    expect(made?.result).toBe(10_000);
    const names = new Set(made?.layout?.slices?.map((slice) => slice.name));
    expect(names.size).toBe(10_000);
    const a = await fastestOf(() => slicesFromGuides(small, FRAME));
    const b = await fastestOf(() => slicesFromGuides(large, FRAME));
    expect(b).toBeLessThan(tenfoldBound(a));
  }, 120_000);

  it('saves at every size asked (Illustrator: no limit; was 10)', () => {
    const scales = Array.from({ length: 16 }, (_, i) => ({
      scale: 0.25 * (i + 1),
      suffix: `@${i}`,
      format: 'png' as const,
    }));
    const photo = after(EMPTY, setSliceScales(EMPTY, scales));
    expect(sliceScalesOf(photo)).toHaveLength(16);
  });
});

describe('variables and data sets (Photoshop: no limit; were 100 and 1000)', () => {
  /** `n` text layers, each with a text variable `v<i>`. */
  function withVariables(n: number) {
    let photo: PhotoDocument = EMPTY;
    for (let i = 0; i < n; i++) {
      const text = layered(photo, 'layer:text', { values: { text: `${i}` } });
      photo = after(
        text.photo,
        defineVariable(text.photo, {
          layer: text.id,
          kind: 'text',
          name: `v${i}`,
        }),
      );
    }
    return photo;
  }

  it('defines more than 100 variables', () => {
    const photo = withVariables(120);
    expect(photo.variables?.list).toHaveLength(120);
  }, 120_000);

  it('imports every row of a sheet, in time with the rows', async () => {
    const photo = withVariables(3);
    const sheet = (rows: number) =>
      [
        'v0,v1,v2',
        ...Array.from({ length: rows }, (_, i) => `a${i},b${i},c${i}`),
      ].join('\n');
    const small = sheet(2_000);
    const large = sheet(20_000);
    const made = importDataSets(photo, large);
    expect(made?.result.sets).toBe(20_000);
    const sets = made?.variables?.sets ?? [];
    expect(sets.at(-1)?.name).toBe('Data Set 20000');
    expect(Object.keys(sets.at(-1)?.values ?? {})).toHaveLength(3);
    const a = await fastestOf(() => importDataSets(photo, small));
    const b = await fastestOf(() => importDataSets(photo, large));
    expect(b).toBeLessThan(tenfoldBound(a));
    // And one more set after them all.
    const more = after(photo, made);
    expect(addDataSet(more)).not.toBeNull();
  }, 120_000);
});

describe('Lightroom’s print, slideshow, web and book (no limit; were 200 pages, 100 cells, 500 slides, 500 photos, 240 pages)', () => {
  it('prints every page the photos fill, and every cell', () => {
    const grid = normalizePrintSettings({ rows: 1, columns: 1 });
    expect(printPages(grid, printPhotos(300))).toHaveLength(300);
    const cells = normalizePrintSettings({
      layout: 'cells',
      cells: Array.from({ length: 150 }, (_, i) => ({
        x: (i % 15) * 0.5,
        y: Math.floor(i / 15) * 0.5,
        width: 0.4,
        height: 0.4,
      })),
    });
    const [page] = printPages(cells, printPhotos(150));
    expect(page.slots).toHaveLength(150);
  }, 120_000);

  it('shows every photo as a slide', () => {
    expect(slideshowSlides(DEFAULT_SLIDESHOW, printPhotos(600))).toHaveLength(
      600,
    );
  }, 120_000);

  it('makes a page for every photo of a web gallery', () => {
    const photos: GalleryPhoto[] = Array.from({ length: 1_200 }, (_, n) => ({
      facts: { name: `p${n}`, width: 600, height: 400, today: '2026-10-24' },
      large: { path: `images/${n}.jpg`, width: 600, height: 400 },
      thumb: { path: `thumbs/${n}.jpg`, width: 480, height: 320 },
    }));
    const pages = webGalleryPages(DEFAULT_WEB_GALLERY, photos);
    // The grid, a page a photo, the style sheet, the script.
    expect(pages).toHaveLength(1_203);
    expect(pages.some((page) => page.path === 'photos/1200.html')).toBe(true);
  }, 120_000);

  it('lays a book out on as many pages as its photos take', () => {
    const settings = normalizeBookSettings({
      layouts: ['one'],
      cover: null,
      pageNumbers: false,
      texts: [{ text: 'The end', page: 499 }],
    });
    const pages = bookPages(settings, printPhotos(500));
    expect(pages.length).toBeGreaterThanOrEqual(500);
    expect(settings.texts[0].page).toBe(499);
  }, 120_000);
});

describe('libraries and keywords (no limit; were 500 items, 100 keywords a photo, 5000 in the list, 20 synonyms)', () => {
  it('keeps every item saved to a shared library, in time with the items', async () => {
    const swatches = (n: number) => ({
      swatches: Array.from({ length: n }, (_, i) => ({
        id: `s${i}`,
        name: `Swatch ${i}`,
        color: '#336699',
        global: false,
      })),
    });
    const small = swatches(1_000);
    const large = swatches(10_000);
    const saved = saveToLibrary({}, large);
    expect(readLibrary(saved?.library).swatches).toHaveLength(10_000);
    const a = await fastestOf(() => saveToLibrary(small, small));
    const b = await fastestOf(() => saveToLibrary(large, large));
    expect(b).toBeLessThan(tenfoldBound(a));
  }, 120_000);

  it('keeps every keyword of a photo', () => {
    const words = Array.from({ length: 500 }, (_, i) => `word ${i}`);
    expect(uniqueKeywords(words)).toHaveLength(500);
  });

  it('keeps a list of 100,000 keywords, read and searched in time with it', async () => {
    /** `n` keywords, ten under each of the ones before. */
    const list = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        name: `k${i}`,
        ...(i ? { parent: `k${Math.floor((i - 1) / 10)}` } : {}),
      }));
    const small = list(10_000);
    const large = list(100_000);
    const read = readKeywordList(large);
    expect(read).toHaveLength(100_000);
    expect(keywordPath(read, 'k99999')).toEqual([
      'k0',
      'k9',
      'k99',
      'k999',
      'k9999',
      'k99999',
    ]);
    const a = await fastestOf(() => readKeywordList(small));
    const b = await fastestOf(() => readKeywordList(large));
    expect(b).toBeLessThan(tenfoldBound(a));
    // A search over many photos finds each keyword without a scan of the list.
    const words = ['k5', 'k5555', 'k99999'];
    const searchSmall = readKeywordList(small);
    const c = await fastestOf(() => {
      for (let i = 0; i < 2_000; i++) broaderKeywords(searchSmall, words);
    });
    const d = await fastestOf(() => {
      for (let i = 0; i < 2_000; i++) broaderKeywords(read, words);
    });
    expect(d).toBeLessThan(tenfoldBound(c));
  }, 120_000);

  it('keeps every synonym of a keyword', () => {
    const synonyms = Array.from({ length: 40 }, (_, i) => `other ${i}`);
    const list = setKeyword([], 'Paris', { synonyms });
    expect(list?.[0].synonyms).toHaveLength(40);
    expect(readKeywordList(list)[0].synonyms).toHaveLength(40);
  });
});

describe('a tracklog (Lightroom stops at 50,000 points; was 200,000)', () => {
  it('reads every point of a long track', () => {
    const start = Date.parse('2026-10-01T00:00:00Z');
    const points = Array.from(
      { length: 250_000 },
      (_, i) =>
        `<trkpt lat="${(i % 90) / 2}" lon="${(i % 180) / 2}"><time>${new Date(start + i * 1000).toISOString()}</time></trkpt>`,
    );
    const track = readTrack(
      `<gpx><trk><trkseg>${points.join('')}</trkseg></trk></gpx>`,
    );
    expect(track).toHaveLength(250_000);
  }, 120_000);
});

describe('blends and actions', () => {
  it('blends Illustrator’s most Specified Steps, 1000 (was 100)', () => {
    const a = layered(EMPTY, 'layer:shape', {
      values: {
        placement: { x: 0, y: 0, width: 0.1, height: 0.1, rotation: 0 },
      },
    });
    const b = layered(a.photo, 'layer:shape', {
      values: {
        placement: { x: 0.9, y: 0.9, width: 0.1, height: 0.1, rotation: 0 },
      },
    });
    const blend = (count: number) =>
      blendSteps(b.photo, {
        from: a.id,
        to: b.id,
        count,
        frame: { width: 1000, height: 1000 },
      });
    expect(blend(1000)?.result).toHaveLength(1000);
    // Past it, nothing rather than fewer than asked.
    expect(blend(1001)).toBeNull();
  }, 120_000);

  it('records and keeps every command of an action (Photoshop: no limit; was 200)', () => {
    const next = layered(EMPTY, 'layer:shape').photo;
    const entries = Array.from({ length: 250 }, () => ({
      label: 'Add shape',
      before: EMPTY,
      after: next,
    }));
    const commands = recordCommands(entries);
    expect(commands).toHaveLength(250);
    expect(
      readActions([{ id: 'a', name: 'Many', commands }])[0].commands,
    ).toHaveLength(250);
  });
});

describe('a selection (no limit; was 40 parts, then nested and, eight deep, dropped)', () => {
  it('keeps every part added, side by side, in one flat list', () => {
    let photo = EMPTY;
    for (let i = 0; i < 400; i++) {
      const rect = {
        kind: 'rect' as const,
        rect: {
          x: (i % 20) / 20,
          y: Math.floor(i / 20) / 20,
          width: 0.02,
          height: 0.02,
        },
      };
      photo = after(photo, selectArea(photo, rect, 'add'));
    }
    expect(photo.area?.parts).toHaveLength(400);
    expect(photo.area?.parts.every((part) => part.shape.kind === 'rect')).toBe(
      true,
    );
  }, 120_000);
});

describe('ranges at least Lightroom’s, Photoshop’s and Illustrator’s (RT-139)', () => {
  it('prints a grid of any rows and columns (was 20 × 20)', () => {
    const grid = normalizePrintSettings({
      rows: 40,
      columns: 30,
      margins: { top: 0, right: 0, bottom: 0, left: 0 },
      spacing: { x: 0, y: 0 },
    });
    expect([grid.rows, grid.columns]).toEqual([40, 30]);
    const [page] = printPages(grid, printPhotos(1_200));
    expect(page.slots).toHaveLength(1_200);
  });

  it('lays a web gallery out in any number of columns (was 1–10)', () => {
    const gallery = normalizeWebGallerySettings({ columns: 24 });
    expect(gallery.columns).toBe(24);
  });

  it('makes a web gallery’s pictures any size, never past the photo’s own (were 64–1200 and 320–4096 px)', () => {
    const gallery = normalizeWebGallerySettings({ thumb: 16, large: 8_000 });
    expect([gallery.thumb, gallery.large]).toEqual([16, 8_000]);
    // A photo smaller than asked is kept its own size, never enlarged.
    expect(webGalleryExports(gallery).large.size).toMatchObject({
      long: 8_000,
      enlarge: false,
    });
    const big = normalizeWebGallerySettings({ thumb: 2_000, large: 1 });
    expect([big.thumb, big.large]).toEqual([2_000, 1]);
  });

  it('shows a slide as long as a video goes, and fits it to long music (was 0.1–60 seconds)', () => {
    const slideshow = normalizeSlideshowSettings({ slide: 600 });
    expect(slideshow.slide).toBe(600);
    expect(normalizeSlideshowSettings({ slide: 40_000 }).slide).toBe(36_000);
    // Three slides to an hour of music: each as long as it takes.
    const fitted = fittedToMusic(
      { ...slideshow, fade: 0, fitToMusic: true },
      3,
      3_600,
    );
    expect(fitted.slide).toBe(1_200);
  });

  it('exports for screens at 0.01× to 1000×, as far as the size in % goes (was 0.1–10)', () => {
    const settings = normalizeExportSettings({
      screens: [
        { scale: 0.01, suffix: '@tiny', format: 'png' },
        { scale: 1000, suffix: '@1000x', format: 'png' },
      ],
    });
    expect(settings.screens?.map((each) => each.scale)).toEqual([0.01, 1000]);
  });

  it('sets type from Photoshop’s 0.01 pt with no most, tracking −100–1000% (were 4–144 and 4–400 pt, 0.5–30%, 1–40%, −10–60%)', () => {
    const print = normalizePrintSettings({
      caption: { text: '{name}', size: 2_000, tracking: 1_000 },
      plate: { text: 'Studio', size: 0.01, tracking: -100 },
    });
    expect([print.caption?.size, print.caption?.tracking]).toEqual([
      2_000, 1_000,
    ]);
    expect([print.plate?.size, print.plate?.tracking]).toEqual([0.01, -100]);
    const book = normalizeBookSettings({
      texts: [{ page: 1, text: 'Words', size: 0.01 }],
      cover: { title: 'Title', size: 2_000 },
    });
    expect([book.texts[0].size, book.cover?.size]).toEqual([0.01, 2_000]);
    const slideshow = normalizeSlideshowSettings({
      texts: [
        { text: 'small', size: 0.001 },
        { text: 'large', size: 200 },
      ],
    });
    expect(slideshow.texts.map((text) => text.size)).toEqual([0.001, 200]);
    const watermark = normalizeExportSettings({
      watermark: { text: '©', size: 80 },
    }).watermark;
    expect(watermark?.size).toBe(80);
    // A picture is as wide as the photo at most: past it, nothing more shows.
    expect(
      normalizeExportSettings({ watermark: { picture: 'logo', size: 150 } })
        .watermark?.size,
    ).toBe(100);
  });
});

describe('names as long as given (Photoshop, Illustrator, Lightroom: no limit; were cut at 60 and 80 in silence, RT-139)', () => {
  const name = `A ${'very '.repeat(100)}long name`;

  it('a layer, a slice, a variable, a data set and a count group keep theirs', () => {
    const text = layered(EMPTY, 'layer:text');
    const layerId =
      text.photo.steps.find((step) => step.id === text.id)?.groupId ?? '';
    const renamed = renameGroup(text.photo, layerId, name);
    expect(renamed?.groups?.[layerId].name).toBe(name);
    const sliced = after(
      EMPTY,
      addSlice(EMPTY, { box: { x: 0, y: 0, width: 10, height: 10 }, name }),
    );
    expect(slicesOf(sliced)[0].name).toBe(name);
    let photo = after(
      text.photo,
      defineVariable(text.photo, { layer: text.id, kind: 'text', name }),
    );
    expect(photo.variables?.list?.[0].name).toBe(name);
    photo = after(photo, addDataSet(photo, { name }));
    expect(dataSetOf(photo, name)?.name).toBe(name);
    const counted = after(EMPTY, addCountGroup(EMPTY, { name }));
    expect(counted.layout?.counts?.at(-1)?.name).toBe(name);
  });

  it('a snapshot, a person, a collection and the presets keep theirs', () => {
    expect(takeSnapshot([], EMPTY, name, 1, 's1')[0].name).toBe(name);
    const people = readPeople({
      people: [{ id: 'p1', name }],
      faces: {},
    });
    expect(people.people[0]?.name).toBe(name);
    expect(readCollections([{ id: 'c1', name, works: [] }])[0].name).toBe(name);
    expect(readMetadataPreset({ name, change: { rating: 3 } })?.name).toBe(
      name,
    );
    const preset = developPresetOf(EMPTY, { name, parts: ['tone'] });
    expect(preset?.name).toBe(name);
    expect(readDevelopPreset(JSON.parse(JSON.stringify(preset)))?.name).toBe(
      name,
    );
  });
});

describe('words and turns as Lightroom keeps them (no limit; were cut in silence, RT-152)', () => {
  const long = (n: number) => 'word '.repeat(n / 5);

  it('a book keeps every layout in turn and every page’s words', () => {
    const names = BOOK_LAYOUTS.map((layout) => layout.name);
    const layouts = Array.from(
      { length: 120 },
      (_, i) => names[i % names.length],
    );
    const words = long(10_000);
    const book = normalizeBookSettings({
      layouts,
      texts: [{ page: 1, text: words }],
      cover: { title: long(1_000) },
    });
    expect(book.layouts).toEqual(layouts);
    expect(book.texts[0].text).toBe(words);
    expect(book.cover?.title).toHaveLength(1_000);
  });

  it('a print, a slideshow and a web gallery keep their words', () => {
    const words = long(1_000);
    expect(
      normalizePrintSettings({ caption: { text: words } }).caption?.text,
    ).toBe(words);
    const texts = Array.from({ length: 30 }, (_, i) => ({
      text: `${words}${i}`,
    }));
    const slideshow = normalizeSlideshowSettings({
      texts,
      intro: { text: words },
    });
    expect(slideshow.texts).toHaveLength(30);
    expect(slideshow.texts[29].text).toBe(`${words}29`);
    expect(slideshow.intro?.text).toBe(words);
    const gallery = normalizeWebGallerySettings({
      title: words,
      description: long(5_000),
      caption: words,
    });
    expect([gallery.title, gallery.caption]).toEqual([words, words]);
    expect(gallery.description).toHaveLength(5_000);
  });

  it('a watermark keeps all its words and its font’s name (were 120 and 80 letters)', () => {
    const words = long(1_000);
    const font = `g:${'Font '.repeat(40)}`;
    const watermark = normalizeExportSettings({
      watermark: { text: words, font },
    }).watermark;
    expect([watermark?.text, watermark?.font]).toEqual([words.trim(), font]);
  });

  it('a text variable keeps all its words', () => {
    let photo: PhotoDocument = EMPTY;
    const text = layered(photo, 'layer:text', { values: { text: 'a' } });
    photo = after(
      text.photo,
      defineVariable(text.photo, { layer: text.id, kind: 'text', name: 'v' }),
    );
    const id = photo.variables?.list?.[0]?.id as string;
    const words = long(50_000);
    const made = addDataSet(photo, { name: 'Long', values: { [id]: words } });
    expect(dataSetOf(after(photo, made), 'Long')?.values[id]).toBe(words);
  });
});
