import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  decode,
  exported,
  newCanvas,
  type Point,
  setValues,
  start,
  undo,
} from '../agent';

/*
 * Korean set as in print (docs/build/items/N-07.md), as an agent sets it:
 * what the finished picture shows, and the same in an SVG and once the text
 * is outlines. The font is made here: a letter is a block in its square, a
 * mark a block in the half its ink is in.
 */

const SIZE = 400;
/** 10% of the canvas: a letter of Korean is 40 px. */
const EM = 40;

function squareFont(letters: string): Buffer {
  const { Font, Glyph, Path } = require('opentype.js');
  const glyph = (letter: string) => {
    const wide = letter > '\u2fff' || /[\u1100-\u11ff]/.test(letter);
    const [from, to] = /[「（]/.test(letter)
      ? [600, 900]
      : /[」）、。]/.test(letter)
        ? [100, 400]
        : wide
          ? [100, 900]
          : [100, 500];
    const path = new Path();
    path.moveTo(from, 0);
    path.lineTo(to, 0);
    path.lineTo(to, 700);
    path.lineTo(from, 700);
    path.close();
    const code = letter.codePointAt(0) ?? 0;
    return new Glyph({
      name: `u${code}`,
      unicode: code,
      advanceWidth: wide ? 1000 : 600,
      path,
    });
  };
  const blank = (name: string, unicode?: number) =>
    new Glyph({ name, unicode, advanceWidth: 250, path: new Path() });
  return Buffer.from(
    new Font({
      familyName: 'Squares',
      styleName: 'Regular',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      glyphs: [
        blank('.notdef'),
        blank('space', 32),
        ...[...new Set(letters.replaceAll(/\s/g, ''))].map(glyph),
      ],
    }).toArrayBuffer(),
  );
}

/** A white canvas, and the font of these letters wherever one is asked for. */
async function canvasFor(page: Page, letters: string) {
  const headers = { 'Access-Control-Allow-Origin': '*' };
  const file = squareFont(letters);
  const font = { contentType: 'font/ttf', headers, body: file };
  await page
    .context()
    .route('https://fonts.gstatic.com/stub/**', (route) => route.fulfill(font));
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/@fontsource/**', (route) =>
      route.request().url().endsWith('.css')
        ? route.fulfill({
            contentType: 'text/css',
            headers,
            body: `@font-face { font-family: 'Squares'; src: url(./files/squares.woff) format('woff'); }`,
          })
        : route.fulfill(font),
    );
  await start(page);
  await newCanvas(page, SIZE, SIZE, '#ffffff', 'korean');
}

const korean = async (page: Page, text: string, values: object = {}) => {
  const { stepId } = await addLayer(page, 'layer:text', {
    text,
    font: 'g:Noto Sans KR',
    weight: 400,
    color: '#000000',
    size: 10,
    align: 'left',
    position: 'free',
    fit: 'wrap',
    // Six letters of Korean and a half across.
    placement: box(0.1, 0.1, 0.65, 0.8),
    ...values,
  });
  return stepId as string;
};

const POINTS: Point[] = Array.from({ length: 200 * 200 }, (_, i) => [
  ((i % 200) + 0.5) / 200,
  (Math.floor(i / 200) + 0.5) / 200,
]);
type File = Awaited<ReturnType<typeof exported>>;
/** Which of the points are ink. */
const inkOf = async (page: Page, file: File) =>
  (await decode(page, file, POINTS)).pixels.map(([red]) => red < 128);

/** The blocks along each line of letters, [from, to] in pixels from the box's left. */
async function rows(page: Page) {
  const ink = await inkOf(page, await exported(page));
  const all: [number, number][][] = [];
  let within = false;
  for (let y = 0; y < 200; y++) {
    const row = ink.slice(y * 200, (y + 1) * 200);
    const has = row.some(Boolean);
    if (has && !within) {
      const blocks: [number, number][] = [];
      row.forEach((on, x) => {
        if (on && !row[x - 1]) blocks.push([x * 2 - EM, x * 2 - EM]);
        if (on) blocks[blocks.length - 1][1] = x * 2 + 2 - EM;
      });
      all.push(blocks);
    }
    within = has;
  }
  return all;
}
/** How many letters stand in each line. */
const counts = async (page: Page) =>
  (await rows(page)).map(({ length }) => length);

test('Korean breaks between its words, or at any letter so its lines fill; no line starts with a full stop', async ({
  page,
}) => {
  const text = '가나다라 마바사아 자차카타파.';
  await canvasFor(page, text);
  const id = await korean(page, text);
  // Six and a half letters a line.
  expect(await counts(page)).toEqual([4, 4, 6]);
  await setValues(page, id, { breaks: 'letters' });
  // Spaces take a quarter: 가나다라 마바 / 사아 자차카타 / 파.
  expect(await counts(page)).toEqual([6, 6, 2]);
  // One letter less to a line: 파 goes with its full stop.
  await setValues(page, id, {
    text: '가나다라마바사아자차카타.',
    placement: box(0.1, 0.1, 0.6, 0.8),
  });
  expect(await counts(page)).toEqual([6, 5, 2]);
});

test('one paragraph of a text breaks its own way, by an agent', async ({
  page,
}) => {
  const text = '가나다라 마바사아\n가나다라 마바사아';
  await canvasFor(page, text);
  const id = await korean(page, text);
  expect(await counts(page)).toEqual([4, 4, 4, 4]);
  await call(page, 'text_style', {
    photoId: null,
    stepId: id,
    action: 'paragraphs',
    at: { paragraphs: [1] },
    style: { breaks: 'letters' },
    text: null,
  });
  expect(await counts(page)).toEqual([4, 4, 6, 2]);
  await undo(page);
  expect(await counts(page)).toEqual([4, 4, 4, 4]);
});

test('room goes between Korean and Latin that touch, and only there', async ({
  page,
}) => {
  const text = '가A나 B다';
  await canvasFor(page, text);
  const id = await korean(page, text);
  const [plain] = await rows(page);
  await setValues(page, id, { latinGap: 25 });
  const [apart] = await rows(page);
  const moved = apart.map(([from], i) => from - plain[i][0]);
  // 10 px at each of 가A, A나 and B다; a space needs none more.
  const want = [0, 10, 20, 20, 30];
  for (const [i, by] of moved.entries()) {
    expect(Math.abs(by - want[i]), `letter ${i}`).toBeLessThanOrEqual(2);
  }
});

test('full-width marks close up where they meet and at a line’s ends', async ({
  page,
}) => {
  const text = '「가」「나」다';
  await canvasFor(page, text);
  const id = await korean(page, text, { placement: box(0.1, 0.1, 0.8, 0.8) });
  const places = async () => (await rows(page))[0].map(([from]) => from);
  const near = (found: number[], want: number[]) => {
    expect(found).toHaveLength(want.length);
    for (const [i, at] of want.entries()) {
      expect(Math.abs(found[i] - at), `letter ${i}`).toBeLessThanOrEqual(2);
    }
  };
  // Squares of 40; an opening mark's ink starts at 24, a closing one's at 4.
  near(await places(), [24, 44, 84, 144, 164, 204, 244]);
  await setValues(page, id, { wideMarks: 'trim' });
  // The first gives up its blank at the line's start, 」「 one of their two.
  near(await places(), [4, 24, 64, 104, 124, 164, 204]);
  await setValues(page, id, { wideMarks: 'half' });
  near(await places(), [4, 24, 64, 84, 104, 144, 164]);
});

for (const [name, values] of [
  [
    'lines',
    { align: 'justify', breaks: 'letters', latinGap: 25, wideMarks: 'trim' },
  ],
  ['columns', { orientation: 'vertical', acrossDigits: 2, breaks: 'letters' }],
] as const) {
  test(`${name} of Korean stand in the same places in the picture, an SVG and as outlines`, async ({
    page,
  }) => {
    const text = '가나AB다라「마바」사 아자12월 차카타, 파하. 가나다라마';
    await canvasFor(page, text);
    const id = await korean(page, text, values);
    const picture = await inkOf(page, await exported(page));
    const count = picture.filter(Boolean).length;
    expect(count).toBeGreaterThan(4000);
    /** How much of it stands elsewhere: the edges of blocks alone. */
    const elsewhere = (other: boolean[]) =>
      other.filter((on, i) => on !== picture[i]).length / count;
    const svg = await exported(page, { format: 'svg' });
    expect(svg.bytes.toString('utf8')).not.toContain('<image ');
    expect(elsewhere(await inkOf(page, svg))).toBeLessThan(0.03);
    await call(page, 'layer', {
      photoId: null,
      id,
      action: 'to_path',
      name: null,
      with: null,
    });
    expect(elsewhere(await inkOf(page, await exported(page)))).toBeLessThan(
      0.03,
    );
  });
}
