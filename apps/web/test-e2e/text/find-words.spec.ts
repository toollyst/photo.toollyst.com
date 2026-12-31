import type { Page } from '@playwright/test';
import { MOD } from '../design/pen';
import { addLayer, call, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { blank } from '../selection/area-draw';
import { stubSpelling } from './spelling';
import {
  at,
  drawn,
  field,
  press,
  SIZE,
  said,
  texts,
  textThere,
  undo,
} from './typing';

/*
 * The words of all the photo's texts looked through by hand
 * (docs/build/items/S-62.md): found and replaced, their spelling checked,
 * one font changed for another, and their case.
 */

test.beforeEach(async ({ page }) => {
  await start(page);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
});

const button = (page: Page, name: string) =>
  ui(page).column.getByRole('button', { name, exact: true });
const box = (x: number, y: number, more = {}) => ({
  x,
  y,
  width: 0.4,
  height: 0.3,
  rotation: 0,
  ...more,
});
const lines = (page: Page, text: string, placement: object, more = {}) =>
  textThere(page, { text, size: 9, fit: 'wrap', placement, ...more });
const find = async (page: Page, words: string) => {
  await page.keyboard.press(`${MOD}+f`);
  const own = ui(page).column.getByRole('searchbox', { name: 'Find' });
  await expect(own).toBeFocused();
  await own.fill(words);
  return own;
};
const count = (page: Page) => page.locator('[data-words-count]');
/** The middle of what the hand is at, in the canvas's pixels. */
const now = (page: Page) =>
  page.evaluate((width) => {
    const mark = document.querySelector('[data-word-now]');
    const photo = mark?.closest('[data-photo-shown]')?.getBoundingClientRect();
    const own = mark?.getBoundingClientRect();
    if (!own || !photo) return null;
    const px = width / photo.width;
    return {
      x: (own.x + own.width / 2 - photo.x) * px,
      y: (own.y + own.height / 2 - photo.y) * px,
    };
  }, SIZE[0]);

test('⌘F finds words in every text, turned and on a line too, and goes round them', async ({
  page,
}) => {
  await lines(page, 'Big sale', box(0.05, 0.05));
  await lines(page, 'the big day', box(0.5, 0.5, { rotation: 20 }));
  await textThere(page, {
    text: 'big round',
    size: 7,
    path: [
      {
        points: [
          { x: 0, y: 0.5 },
          { x: 1, y: 0.5 },
        ],
        closed: false,
      },
    ],
    placement: { x: 0.1, y: 0.8, width: 0.8, height: 0.2, rotation: 0 },
  });
  await drawn(page);
  const own = await find(page, 'big');
  await expect(count(page)).toHaveText('1 of 3');
  await expect(page.locator('[data-words-found]')).toHaveCount(3);
  // The top text's first: along the line, at its start.
  const line = await now(page);
  expect(line?.x).toBeGreaterThan(120);
  expect(line?.x).toBeLessThan(230);
  expect(line?.y).toBeGreaterThan(660);
  expect(line?.y).toBeLessThan(725);
  await own.press('Enter');
  await expect(count(page)).toHaveText('2 of 3');
  await own.press('Enter');
  const flat = await now(page);
  expect(flat?.x).toBeLessThan(170);
  expect(flat?.y).toBeLessThan(130);
  await own.press('Enter');
  await expect(count(page)).toHaveText('1 of 3');
  await own.press('Shift+Enter');
  await expect(count(page)).toHaveText('3 of 3');
  await button(page, 'Match case').click();
  await expect(count(page)).toHaveText('1 of 2');
  await button(page, 'Whole words').click();
  await own.fill('bi');
  await expect(count(page)).toHaveText('Nothing found');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-find-words]')).toHaveCount(0);
});

test('a press on one found goes to it, and one off the screen is brought there', async ({
  page,
}) => {
  await lines(page, 'one here', box(0.02, 0.02));
  await lines(page, 'one there', box(0.6, 0.8));
  await drawn(page);
  await find(page, 'one');
  await expect(count(page)).toHaveText('1 of 2');
  await press(page, [80, 60]);
  await expect(count(page)).toHaveText('2 of 2');
  // So big that only a part of the photo is seen.
  for (let i = 0; i < 4; i++) {
    await ui(page).editor.getByRole('button', { name: 'Zoom in' }).click();
  }
  await button(page, 'The next one').click();
  const stage = await ui(page).stage.boundingBox();
  await expect
    .poll(async () => {
      const mark = await page.locator('[data-word-now]').boundingBox();
      return (
        !!mark &&
        !!stage &&
        mark.x > stage.x &&
        mark.y > stage.y &&
        mark.x + mark.width < stage.x + stage.width &&
        mark.y + mark.height < stage.y + stage.height
      );
    })
    .toBe(true);
});

test('one or all are replaced, the letters round them as they were, each one Undo', async ({
  page,
}) => {
  const id = await textThere(page, {
    text: '80% off, 80% best',
    size: 9,
    fit: 'fill',
    placement: { x: 0.1, y: 0.1, width: 0.6, height: 0.1, rotation: 0 },
    runs: [{ start: 9, end: 12, color: '#ff0000' }],
  });
  await drawn(page);
  const before = await undos(page);
  await find(page, '80');
  const other = ui(page).column.getByRole('textbox', { name: 'Replace with' });
  await other.fill('100');
  await button(page, 'Replace').click();
  await expect.poll(() => said(page)).toEqual(['100% off, 80% best']);
  await expect(count(page)).toHaveText('1 of 1');
  await button(page, 'Replace').click();
  await expect.poll(() => said(page)).toEqual(['100% off, 100% best']);
  const [text] = await texts(page);
  expect(text.runs).toEqual([{ start: 10, end: 14, color: '#ff0000' }]);
  // As big as they were: the box is wider, not the letters smaller.
  expect((text.values.placement as { width: number }).width).toBeGreaterThan(
    0.6,
  );
  expect(await undos(page)).toBe(before + 2);
  await undo(page);
  await undo(page);
  await expect.poll(() => said(page)).toEqual(['80% off, 80% best']);
  // With nothing, they are only taken away.
  await other.fill('');
  await button(page, 'Replace all').click();
  await expect.poll(() => said(page)).toEqual(['% off, % best']);
  expect(id).toBeTruthy();
});

test('wrong words of two languages are underlined, and set right by a press', async ({
  page,
}) => {
  await stubSpelling(page);
  await lines(page, '가을 하늘은 몇일 되요', box(0.05, 0.05));
  await lines(page, 'Big sael today today Toollyst', box(0.5, 0.5));
  await drawn(page);
  await ui(page)
    .column.getByRole('button', { name: 'Change the words' })
    .click();
  await page.getByRole('menuitem', { name: 'Check spelling' }).click();
  await expect(count(page)).toHaveText('1 of 5');
  await expect(page.locator('[data-words-wrong]')).toHaveCount(2);
  await expect(page.locator('[data-word-in-text] mark')).toHaveText('sael');
  const might = page.locator('[data-suggestions]');
  await expect(might.getByRole('button')).toHaveText(['sale', 'seal']);
  await might.getByRole('button', { name: 'sale' }).click();
  await expect
    .poll(() => said(page))
    .toEqual(['가을 하늘은 몇일 되요', 'Big sale today today Toollyst']);
  await expect(count(page)).toHaveText('1 of 4');
  await button(page, 'Said twice: take one away').click();
  await expect
    .poll(async () => (await said(page))[1])
    .toBe('Big sale today Toollyst');
  await button(page, 'Add to my words').click();
  await expect(count(page)).toHaveText('1 of 2');
  await expect(might.getByRole('button')).toHaveText(['며칠']);
  await might.getByRole('button').click();
  // What the dictionary takes for a word is a slip all the same.
  await expect(might.getByRole('button')).toHaveText(['돼요']);
  await button(page, 'It is right here').click();
  await expect(ui(page).column.getByText('No wrong word found.')).toBeVisible();
  await expect(page.locator('[data-words-wrong]')).toHaveCount(0);
  expect((await said(page))[0]).toBe('가을 하늘은 며칠 되요');
});

test('without a connection it says so, and tries again', async ({
  page,
  consoleErrors,
}) => {
  const line = await stubSpelling(page, { down: true });
  await lines(page, 'Big sael', box(0.05, 0.05));
  await page.keyboard.press(`${MOD}+f`);
  await button(page, 'Spelling').click();
  await expect(
    ui(page).column.getByText('The dictionary couldn’t be loaded'),
  ).toBeVisible();
  line.back();
  await button(page, 'Try again').click();
  await expect(count(page)).toHaveText('1 of 1');
  consoleErrors.length = 0;
});

test('a font is changed for another in all the texts', async ({ page }) => {
  await lines(page, 'Autumn', box(0.05, 0.05), { font: 'sans' });
  await lines(page, 'Winter', box(0.5, 0.5), {
    font: 'serif',
    runs: [{ start: 0, end: 3, font: 'sans' }],
  });
  await page.keyboard.press(`${MOD}+f`);
  await button(page, 'Fonts').click();
  const fonts = ui(page).column.getByRole('button', { name: /^Font: / });
  await expect(fonts).toHaveCount(2);
  await expect(fonts.first()).toHaveAccessibleName('Font: Sans');
  await fonts.first().click();
  await page.getByRole('combobox', { name: 'Search fonts' }).fill('mono');
  await page.getByRole('option').first().click();
  await expect
    .poll(async () => (await texts(page)).map(({ values }) => values.font))
    .toEqual(['mono', 'serif']);
  expect((await texts(page))[1].runs[0].font).toBe('mono');
});

test('the case of the letters picked is changed, or of all of the text', async ({
  page,
}) => {
  await lines(page, 'big sale. "today"', box(0.05, 0.05));
  await drawn(page);
  const menu = async (name: string) => {
    await button(page, 'Change the words').click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  };
  await menu('First of a sentence');
  await expect.poll(() => said(page)).toEqual(['Big sale. "Today"']);
  await menu('Smart punctuation');
  await expect.poll(() => said(page)).toEqual(['Big sale. “Today”']);
  // "sale" picked by two presses.
  await page.mouse.dblclick(...(await at(page, [230, 80])));
  await expect(field(page)).toBeFocused();
  await page.mouse.dblclick(...(await at(page, [230, 80])));
  await expect(page.locator('[data-letters-picked="4-8"]')).toBeAttached();
  await menu('CAPITAL LETTERS');
  await expect.poll(() => said(page)).toEqual(['Big SALE. “Today”']);
  await expect(field(page)).toBeFocused();
  // What is picked is what is looked for.
  await page.keyboard.press(`${MOD}+f`);
  await expect(
    ui(page).column.getByRole('searchbox', { name: 'Find' }),
  ).toHaveValue('SALE');
});

test('an agent finds what is wrong by the same dictionaries', async ({
  page,
}) => {
  await stubSpelling(page);
  await addLayer(page, 'layer:text', { text: '몇일 sael', position: 'free' });
  const { misspelled } = (await call(page, 'find_text', {
    photoId: null,
    action: 'spelling',
    find: null,
    replace: null,
    matchCase: null,
    wholeWord: null,
    stepIds: null,
    language: null,
    words: null,
    to: null,
  })) as { misspelled: object[] };
  expect(misspelled).toMatchObject([
    { word: '몇일', language: 'ko', suggestions: ['며칠'] },
    { word: 'sael', language: 'en-us', suggestions: ['sale', 'seal'] },
  ]);
});
