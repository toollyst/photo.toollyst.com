import { EN_US_EXCEPTIONS, EN_US_PATTERNS } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  blockFont,
  box,
  call,
  colorsAt,
  type Exported,
  exported,
  newCanvas,
  setValues,
  start,
} from '../agent';

/*
 * Styles on parts of one text, as an agent sets them (text_style): a word
 * larger, another in red, underlined letters, justified paragraphs, and an
 * SVG keeping each color's letters as vectors. Checked on the finished
 * picture by where its ink is.
 */

/** A black 400 × 300 canvas. */
async function poster(page: Page) {
  await start(page);
  return newCanvas(page, 400, 300, '#000000', 'styles');
}

type Ink = { left: number; top: number; right: number; bottom: number };

/** The box around a finished picture's pixels of one kind ("light" or "red"), and their count. */
function inkOf(
  page: Page,
  file: Pick<Exported, 'base64' | 'mimeType'>,
  kind: 'light' | 'red',
): Promise<{ box: Ink | null; count: number }> {
  return page.evaluate(
    async ({ data, type, kind }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type });
      let source: CanvasImageSource;
      let width: number;
      let height: number;
      if (type === 'image/svg+xml') {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url;
        await image.decode();
        URL.revokeObjectURL(url);
        source = image;
        width = image.naturalWidth;
        height = image.naturalHeight;
      } else {
        const bitmap = await createImageBitmap(blob);
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
      }
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(source, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      let box: Ink | null = null;
      let count = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
          const hit =
            kind === 'red' ? r > 160 && g < 80 && b < 80 : r + g + b > 384;
          if (!hit) continue;
          count += 1;
          box = box
            ? {
                left: Math.min(box.left, x),
                top: Math.min(box.top, y),
                right: Math.max(box.right, x + 1),
                bottom: Math.max(box.bottom, y + 1),
              }
            : { left: x, top: y, right: x + 1, bottom: y + 1 };
        }
      }
      return { box, count };
    },
    { data: file.base64, type: file.mimeType, kind },
  );
}

const inkNow = async (page: Page, kind: 'light' | 'red' = 'light') =>
  inkOf(page, await exported(page, {}), kind);

const style = (
  page: Page,
  stepId: string,
  action: 'characters' | 'paragraphs' | 'edit',
  at: Record<string, unknown> | null,
  values: Record<string, unknown> | null,
  text: string | null = null,
) =>
  call(page, 'text_style', {
    photoId: null,
    stepId,
    action,
    at,
    style: values,
    text,
  });

test('a word larger and another red, on one baseline', async ({ page }) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'BIG and red',
    color: '#ffffff',
    size: 8,
    position: 'center',
  });
  const id = text.stepId as string;
  const plain = (await inkNow(page)).box;
  expect(plain).not.toBeNull();
  expect((await inkNow(page, 'red')).count).toBe(0);

  expect(
    await style(page, id, 'characters', { find: 'BIG' }, { scale: 300 }),
  ).toMatchObject({ changed: true });
  expect(
    await style(page, id, 'characters', { find: 'red' }, { color: '#ff0000' }),
  ).toMatchObject({ changed: true });
  const big = (await inkNow(page)).box;
  const red = await inkNow(page, 'red');
  // The capitals three times as tall; the line no shorter at its bottom:
  // every letter stands on one baseline.
  const height = (ink: Ink | null) => (ink ? ink.bottom - ink.top : 0);
  expect(height(big)).toBeGreaterThan(height(plain) * 2.5);
  expect(red.count).toBeGreaterThan(20);
  expect(Math.abs((red.box?.bottom ?? 0) - (big?.bottom ?? 0))).toBeLessThan(6);
  // "red" sits right of the big word.
  expect(red.box?.left ?? 0).toBeGreaterThan(200);

  // Edited, the red follows its word.
  await style(page, id, 'edit', { find: 'and' }, null, '&');
  const after = await inkNow(page, 'red');
  expect(after.count).toBeGreaterThan(20);
});

test('turned letters: each about its middle, a tall row lying down', async ({
  page,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'IIII',
    color: '#ffffff',
    size: 20,
    position: 'center',
  });
  const id = text.stepId as string;
  const plain = (await inkNow(page)).box;
  if (!plain) throw new Error('no ink');
  // Upright, each I is a tall bar: the row is taller than a letter is wide.
  expect(
    await style(page, id, 'characters', { find: 'IIII' }, { rotation: 90 }),
  ).toMatchObject({ changed: true });
  const turned = (await inkNow(page)).box;
  if (!turned) throw new Error('no ink');
  // Lying down: the ink no taller than an I is long, and as wide as the row.
  expect(turned.bottom - turned.top).toBeLessThan(
    (plain.bottom - plain.top) * 0.8,
  );
  expect(
    Math.abs((turned.top + turned.bottom - plain.top - plain.bottom) / 2),
  ).toBeLessThan(12);
});

test('Touch Type moves one letter, the others staying where they are', async ({
  page,
}) => {
  await poster(page);
  // 10% of the 300 px side: letters 30 px.
  const text = await addLayer(page, 'layer:text', {
    text: 'IIII',
    color: '#ffffff',
    size: 10,
    position: 'center',
  });
  const plain = (await inkNow(page)).box;
  if (!plain) throw new Error('no ink');
  const touched = await call(page, 'text_style', {
    photoId: null,
    stepId: text.stepId,
    action: 'touch',
    at: null,
    style: null,
    text: null,
    touch: { letter: 3, move: [200, 100] },
  });
  expect(touched).toMatchObject({ changed: true, did: 'Touch Type' });
  const moved = (await inkNow(page)).box;
  if (!moved) throw new Error('no ink');
  // The last I two letters' size (60 px) right and one (30 px) up; the first where it was.
  expect(moved.left).toBeCloseTo(plain.left, -1);
  expect(Math.abs(moved.right - plain.right - 60)).toBeLessThan(6);
  expect(Math.abs(plain.top - moved.top - 30)).toBeLessThan(6);
  expect(moved.bottom).toBeCloseTo(plain.bottom, -1);
});

test('underlined letters draw a bar under the baseline', async ({ page }) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'HHHH',
    color: '#ffffff',
    size: 10,
    position: 'center',
  });
  const plain = (await inkNow(page)).box;
  await style(page, text.stepId as string, 'characters', null, {
    underline: true,
  });
  const underlined = (await inkNow(page)).box;
  // 10% of 30 px under the baseline, 6% thick.
  expect((underlined?.bottom ?? 0) - (plain?.bottom ?? 0)).toBeGreaterThan(2);
  expect(underlined?.left).toBeCloseTo(plain?.left ?? 0, -1);
});

test('justified lines reach the box’s right edge', async ({ page }) => {
  await poster(page);
  const words = 'HH HHH H HHHH HH H HHH HH HHHH H HH HHH H HH';
  const text = await addLayer(page, 'layer:text', {
    text: words,
    color: '#ffffff',
    size: 6,
    position: 'free',
    fit: 'wrap',
    align: 'left',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  const left = (await inkNow(page)).box;
  await setValues(page, text.stepId as string, { align: 'justify' });
  const justified = (await inkNow(page)).box;
  // The box's right edge at 360 px: full lines spread to it.
  expect(justified?.right ?? 0).toBeGreaterThan(352);
  expect(justified?.right ?? 0).toBeGreaterThan(left?.right ?? 0);
  expect(justified?.left).toBe(left?.left);
});

test('No Break keeps the last words together, so one never stands alone', async ({
  page,
}) => {
  await poster(page);
  const line = 'HHHH HHHH HHHH';
  const text = await addLayer(page, 'layer:text', {
    text: line,
    color: '#ffffff',
    size: 6,
    position: 'free',
    fit: 'wrap',
    align: 'left',
    placement: box(0.05, 0.1, 0.9, 0.8),
  });
  const id = text.stepId as string;
  // A box just wide enough for those three words: one more goes on alone.
  const one = (await inkNow(page)).box;
  const width = (one?.right ?? 0) - (one?.left ?? 0);
  await setValues(page, id, {
    text: `${line} NN`,
    placement: box(0.05, 0.1, (width + 8) / 400, 0.8),
  });
  await style(
    page,
    id,
    'characters',
    { find: 'HHHH NN' },
    { color: '#ff0000' },
  );
  const tall = (ink: Ink | null) => (ink ? ink.bottom - ink.top : 0);
  const apart = (await inkNow(page, 'red')).box;
  await style(page, id, 'characters', { find: 'HHHH NN' }, { noBreak: true });
  const together = (await inkNow(page, 'red')).box;
  // The last two words were on two lines; now they share the last one.
  expect(tall(apart)).toBeGreaterThan(tall(together) * 1.8);
  expect(together?.top ?? 0).toBeGreaterThan(apart?.top ?? 0);
});

test('glyph scaling narrows the letters, letter spacing sets them apart', async ({
  page,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'HHHH',
    color: '#ffffff',
    size: 10,
    position: 'free',
    fit: 'wrap',
    align: 'left',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  const id = text.stepId as string;
  const width = (ink: Ink | null) => (ink ? ink.right - ink.left : 0);
  const plain = width((await inkNow(page)).box);
  await setValues(page, id, { glyphScalingDesired: 50 });
  const narrow = width((await inkNow(page)).box);
  expect(narrow).toBeGreaterThan(plain * 0.4);
  expect(narrow).toBeLessThan(plain * 0.6);
  await setValues(page, id, {
    glyphScalingDesired: 100,
    letterSpacingDesired: 100,
  });
  // Three spaces' room more between four letters.
  expect(width((await inkNow(page)).box)).toBeGreaterThan(plain * 1.2);
});

test('hyphenated, a word too long for its line breaks where English allows', async ({
  page,
}) => {
  // The patterns as jsDelivr serves them.
  await page
    .context()
    .route('https://cdn.jsdelivr.net/gh/hyphenation/**', (route) =>
      route.fulfill({
        contentType: 'text/plain',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: route.request().url().endsWith('.hyp.txt')
          ? EN_US_EXCEPTIONS
          : EN_US_PATTERNS,
      }),
    );
  await poster(page);
  // "photography" is wider than the box; "photog-" and "raphy" are not.
  const text = await addLayer(page, 'layer:text', {
    text: 'photography',
    color: '#ffffff',
    size: 10,
    position: 'free',
    fit: 'wrap',
    align: 'left',
    placement: box(0.1, 0.1, 0.3, 0.6),
  });
  const broken = async () =>
    (
      ((await call(page, 'check', { photoId: null }, 'ask')).findings ??
        []) as { issue: string }[]
    ).some((finding) => finding.issue === 'broken-word');
  expect(await broken()).toBe(true);
  const whole = (await inkNow(page)).box;
  await setValues(page, text.stepId as string, { hyphenate: true });
  // The patterns load on each thread for the next measure.
  await expect.poll(broken).toBe(false);
  const hyphenated = (await inkNow(page)).box;
  // Two lines either way; the first now ends in a hyphen, not a letter cut.
  expect(hyphenated?.bottom).toBeGreaterThan(whole?.top ?? 0);
  expect(hyphenated).not.toEqual(whole);
});

test('in Google fonts, an SVG keeps each color’s letters as vectors', async ({
  page,
  outlineFonts,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'TWO COLORS',
    color: '#ffffff',
    font: 'g:Inter',
    position: 'center',
  });
  await style(
    page,
    text.stepId as string,
    'characters',
    { find: 'COLORS' },
    { color: '#ff0000', font: 'Lora' },
  );
  const svg = await exported(page, { format: 'svg' });
  const markup = svg.bytes.toString('utf8');
  expect(outlineFonts.length).toBeGreaterThan(0);
  expect(markup).not.toContain('<image ');
  expect(markup).toContain('#ff0000');
  expect(markup).toContain('#ffffff');
  expect((await inkOf(page, svg, 'red')).count).toBeGreaterThan(20);
});

test('a range’s OpenType and alternate form set its letters from the font', async ({
  page,
  outlineFonts,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'AB office',
    color: '#ffffff',
    font: 'g:Inter',
    position: 'center',
  });
  // The layer alone draws on the canvas: no font file read.
  expect((await inkNow(page)).count).toBeGreaterThan(20);
  expect(outlineFonts).toEqual([]);
  await style(
    page,
    text.stepId as string,
    'characters',
    { find: 'office' },
    { ligatures: 'off', alternate: 1, figures: 'oldstyle' },
  );
  const layers = JSON.stringify(
    await call(page, 'get_photo', {
      photoId: null,
      detail: text.stepId,
    }),
  );
  expect(layers).toContain('"alternate":1');
  expect(layers).toContain('"ligatures":"off"');
  // That range is set from the font's own tables, and still draws.
  expect((await inkNow(page)).count).toBeGreaterThan(20);
  expect(outlineFonts.length).toBeGreaterThan(0);
});

test('tab stops take the letters after a tab to them, a leader filling the room', async ({
  page,
}) => {
  await poster(page);
  const text = await addLayer(page, 'layer:text', {
    text: 'H\tH',
    color: '#ffffff',
    size: 10,
    position: 'free',
    fit: 'wrap',
    align: 'left',
    placement: box(0.05, 0.1, 0.9, 0.5),
    tabStops: '1000 right',
  });
  const id = text.stepId as string;
  // 10% of 300 px is 30 px text: the right stop 300 px along.
  const right = await inkNow(page);
  const span = (ink: Ink | null) => (ink ? ink.right - ink.left : 0);
  expect(span(right.box)).toBeGreaterThan(285);
  expect(span(right.box)).toBeLessThan(305);
  // A left stop halfway: the second H starts there.
  await setValues(page, id, { tabStops: '500 left' });
  const left = await inkNow(page);
  expect(span(left.box)).toBeGreaterThan(150);
  expect(span(left.box)).toBeLessThan(span(right.box) - 100);
  // A leader fills the room before the stop with its letters.
  await setValues(page, id, { tabStops: '1000 right leader _' });
  const led = await inkNow(page);
  expect(span(led.box)).toBeCloseTo(span(right.box), -1);
  expect(led.count).toBeGreaterThan(right.count * 1.5);
});

test('find and replace changes a word in every text layer at once, one undo', async ({
  page,
}) => {
  await poster(page);
  await addLayer(page, 'layer:text', {
    text: 'Big sael',
    color: '#ffffff',
    size: 8,
    position: 'center',
  });
  await addLayer(page, 'layer:text', {
    text: 'Sael today',
    color: '#ffffff',
    size: 8,
    position: 'top',
  });
  const ask = {
    photoId: null,
    matchCase: null,
    wholeWord: true,
    stepIds: null,
    language: null,
    words: null,
    to: null,
  };
  const found = await call(page, 'find_text', {
    ...ask,
    action: 'find',
    find: 'sael',
    replace: null,
  });
  expect(found.found).toHaveLength(2);
  const replaced = await call(page, 'find_text', {
    ...ask,
    action: 'replace',
    find: 'sael',
    replace: 'sale',
  });
  expect(replaced).toMatchObject({ changed: true, replaced: 2 });
  const texts = async () =>
    JSON.stringify(
      await call(page, 'get_photo', { photoId: null, detail: 'layers' }, 'ask'),
    );
  expect(await texts()).toContain('Big sale');
  expect(await texts()).toContain('sale today');
  await call(page, 'undo', { photoId: null, redo: false });
  expect(await texts()).toContain('Big sael');
  expect(await texts()).toContain('Sael today');
});

test('change case and smart punctuation change the letters, a font swaps everywhere', async ({
  page,
}) => {
  await poster(page);
  const { stepId } = await addLayer(page, 'layer:text', {
    text: '"summer sale" -- today...',
    font: 'g:Lora',
    color: '#ffffff',
    size: 8,
    position: 'center',
  });
  const words = {
    photoId: null,
    find: null,
    replace: null,
    matchCase: null,
    wholeWord: null,
    stepIds: null,
    language: null,
    words: null,
    to: null,
  };
  await call(page, 'find_text', { ...words, action: 'case', to: 'upper' });
  await call(page, 'find_text', { ...words, action: 'punctuation' });
  const text = async () =>
    JSON.stringify(
      await call(page, 'get_photo', { photoId: null, detail: stepId }, 'ask'),
    );
  expect(await text()).toContain('“SUMMER SALE” – TODAY…');
  const fonts = await call(page, 'find_text', { ...words, action: 'fonts' });
  expect(fonts.fonts).toEqual([{ font: 'g:Lora', stepIds: [stepId] }]);
  await call(page, 'find_text', {
    ...words,
    action: 'replace_font',
    find: 'g:Lora',
    replace: 'serif',
  });
  expect(await text()).toContain('"font":"serif"');
});

test('text filling a wide box lines up by its Align: left at the left, right at the right (RT-24)', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 100, '#ffffff');
  // A box far wider than the word: its height sets the size.
  const label = await addLayer(page, 'layer:text', {
    text: 'LABEL',
    color: '#000000',
    position: 'free',
    fit: 'fill',
    align: 'left',
    letterSpacing: 30,
    placement: box(0.1, 0.4, 0.8, 0.2),
  });
  // Where the ink starts and ends across the box's middle row, in pixels.
  const inkAcross = async () => {
    const xs = Array.from({ length: 400 }, (_, x) => x);
    const colors = await colorsAt(
      page,
      xs.flatMap((x): [number, number][] =>
        [0.45, 0.5, 0.55].map((y): [number, number] => [(x + 0.5) / 400, y]),
      ),
    );
    const inked = xs.filter((_, i) =>
      colors.slice(i * 3, i * 3 + 3).some(([r]) => r < 128),
    );
    return [inked[0], inked[inked.length - 1]];
  };
  const [left] = await inkAcross();
  // The box runs from 40 to 360 px.
  expect(left).toBeGreaterThanOrEqual(39);
  expect(left).toBeLessThanOrEqual(42);
  await call(page, 'set_values', {
    photoId: null,
    stepId: label.stepId,
    values: { align: 'right' },
    props: null,
  });
  const [, right] = await inkAcross();
  expect(right).toBeGreaterThanOrEqual(357);
  expect(right).toBeLessThanOrEqual(360);
});

test('the Every-line Composer evens a paragraph’s lines where line by line leaves one short', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff', 'composer');
  // Block capitals 12 px wide at 20 px, a space 5 px.
  const { font } = (await call(page, 'open_image', {
    name: 'Block Face.ttf',
    mimeType: 'font/ttf',
    data: blockFont().toString('base64'),
    photoId: null,
  })) as { font: string };
  // A 110 px line: "AAAAA BBB" (101) | "CCC" | "DDDDDDD" line by line;
  // "AAAAA" | "BBB CCC" (77) | "DDDDDDD" evened.
  const { stepId } = await addLayer(page, 'layer:text', {
    text: 'AAAAA BBB CCC DDDDDDD',
    font,
    size: 5,
    color: '#000000',
    align: 'left',
    position: 'free',
    fit: 'wrap',
    placement: box(0.1, 0.1, 0.275, 0.4),
  });
  /** Whether the lines are inked 70 px into the box, each line found where the box's first letters are. */
  const at70 = async () => {
    const rows = 160;
    const column = (x: number) =>
      Array.from({ length: rows }, (_, i): [number, number] => [
        x / 400,
        (40 + i + 0.5) / 400,
      ]);
    const inked = (colors: number[][]) => colors.map(([r]) => r < 128);
    const first = inked(await colorsAt(page, column(46)));
    const far = inked(await colorsAt(page, column(110)));
    const lines: number[] = [];
    first.forEach((ink, i) => {
      if (ink && !first[i - 1]) lines.push(i);
    });
    return lines.map((top) => far[top + 4]);
  };
  expect(await at70()).toEqual([true, false, true]);
  await setValues(page, stepId as string, { composer: 'every-line' });
  expect(await at70()).toEqual([false, true, true]);
});

test('Roman hanging punctuation hangs an opening quote past the margin, the letters lining up', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff', 'hanging');
  const { font } = (await call(page, 'open_image', {
    name: 'Block Face.ttf',
    mimeType: 'font/ttf',
    data: blockFont().toString('base64'),
    photoId: null,
  })) as { font: string };
  // Two lines in a 110 px box at 40 px: a quote, then block capitals.
  const { stepId } = await addLayer(page, 'layer:text', {
    text: '"AAAA BBBB AAAA',
    font,
    size: 5,
    color: '#000000',
    align: 'left',
    position: 'free',
    fit: 'wrap',
    placement: box(0.1, 0.1, 0.275, 0.4),
  });
  /** Whether each line's letters are inked 3 px in from the margin, low in the line where a quote has none. */
  const atMargin = async () => {
    const column = (x: number) =>
      Array.from({ length: 160 }, (_, i): [number, number] => [
        x / 400,
        (40 + i + 0.5) / 400,
      ]);
    const inked = (colors: number[][]) => colors.map(([r]) => r < 128);
    const through = inked(await colorsAt(page, column(70)));
    const margin = inked(await colorsAt(page, column(43)));
    const tops: number[] = [];
    through.forEach((ink, i) => {
      if (ink && !through[i - 1]) tops.push(i);
    });
    return tops.map((top) => margin[top + 10]);
  };
  expect(await atMargin()).toEqual([false, true]);
  await setValues(page, stepId as string, { hangPunctuation: true });
  expect(await atMargin()).toEqual([true, true]);
});

test('a paragraph indented and spaced as far as Photoshop’s 1296 pt on 6 pt type (RT-187)', async ({
  page,
}) => {
  await poster(page);
  const { stepId } = await addLayer(page, 'layer:text', {
    text: 'AB\nCD\nEF',
    color: '#ffffff',
    size: 6,
    align: 'left',
    position: 'free',
    fit: 'wrap',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  const id = stepId as string;
  const plain = await inkNow(page);
  expect(plain.count).toBeGreaterThan(20);

  // 1296 pt on 6 pt type is 21,600% of it: the second paragraph far past
  // the right of the box, the third spaced far back up above the first.
  expect(
    await style(
      page,
      id,
      'paragraphs',
      { paragraphs: [1] },
      {
        indentLeft: 21_600,
      },
    ),
  ).toMatchObject({ changed: true });
  expect(
    await style(
      page,
      id,
      'paragraphs',
      { paragraphs: [2] },
      {
        spaceBefore: -21_600,
      },
    ),
  ).toMatchObject({ changed: true });
  const read = JSON.stringify(
    await call(page, 'get_photo', { photoId: null, detail: id }, 'ask'),
  );
  expect(read).toContain('"indentLeft":21600');
  expect(read).toContain('"spaceBefore":-21600');

  // Only the first paragraph is left on the picture, where it was.
  const left = await inkNow(page);
  expect(left.count).toBeGreaterThan(5);
  expect(left.count).toBeLessThan(plain.count);
  expect(Math.abs((left.box?.top ?? 0) - (plain.box?.top ?? 0))).toBeLessThan(
    2,
  );
  expect(left.box?.bottom ?? 0).toBeLessThan(plain.box?.bottom ?? 0);

  // Warped, it is drawn on a canvas of the block's size first: the block
  // still runs down from the first line, so the first paragraph draws.
  await setValues(page, id, { warp: 'arc', warpBend: 0 });
  expect((await inkNow(page)).count).toBeGreaterThan(5);
});
