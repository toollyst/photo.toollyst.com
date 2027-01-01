import type { Page } from '@playwright/test';

import { call, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import {
  caret,
  caretAt,
  drawn,
  field,
  picked,
  press,
  said,
  textOn,
  texts,
  textThere,
  undo,
} from './typing';

/*
 * Lists, and writing from the right, typed in on the photo by hand
 * (docs/build/items/N-28.md).
 */

test.beforeEach(async ({ page }) => {
  await start(page);
  await textOn(page);
});

const lists = (page: Page) => ui(page).column.locator('[data-text-lists]');
const tap = (page: Page, name: string) =>
  lists(page).getByRole('button', { name, exact: true }).click();
/** Each paragraph's list and level, as its first letter has them. */
const items = async (page: Page) => {
  const [{ text, runs }] = await texts(page);
  let at = 0;
  return text.split('\n').map((line) => {
    const holder = line || at < text.length ? at : at - 1;
    const run = runs.find(({ start, end }) => start <= holder && end > holder);
    at += Array.from(line).length + 1;
    return run?.list ? `${run.list} ${run.listLevel ?? 0}` : null;
  });
};

test('a list goes on with Enter, in with Tab, out with ⇧Tab, and ends at an item with nothing in it', async ({
  page,
}) => {
  await press(page, [300, 200]);
  await page.keyboard.type('Milk');
  await tap(page, 'Numbered list');
  await expect.poll(() => items(page)).toEqual(['number 0']);
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('End');
  await drawn(page);
  const first = (await caret(page))?.x ?? 0;
  await page.keyboard.press('Enter');
  await expect.poll(() => items(page)).toEqual(['number 0', 'number 0']);
  // The caret is where its letters will be, past the number.
  await expect.poll(async () => (await caret(page))?.at).toBe(5);
  expect((await caret(page))?.x ?? 0).toBeLessThan(first);
  await page.keyboard.press('Tab');
  await expect.poll(() => items(page)).toEqual(['number 0', 'number 1']);
  await page.keyboard.type('Oat');
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => items(page)).toEqual(['number 0', 'number 0']);
  // A new line in the same item.
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('two');
  await expect.poll(() => said(page)).toEqual(['Milk\nOat\u2028two']);
  await page.keyboard.press('Enter');
  const before = await undos(page);
  await page.keyboard.press('Enter');
  await expect.poll(() => items(page)).toEqual(['number 0', 'number 0', null]);
  expect(await said(page)).toEqual(['Milk\nOat\u2028two\n']);
  expect(await undos(page)).toBe(before + 1);
  await page.keyboard.type('Done');
  await expect.poll(() => items(page)).toEqual(['number 0', 'number 0', null]);
});

test('⌫ where an item starts takes it out of the list; its marks are picked', async ({
  page,
}) => {
  await press(page, [300, 200]);
  await page.keyboard.type('One');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Two');
  await tap(page, 'Bulleted list');
  await expect.poll(() => items(page)).toEqual(['bullet 0', 'bullet 0']);
  await lists(page).getByRole('button', { name: '→', exact: true }).click();
  await expect
    .poll(async () => (await texts(page))[0].runs[0]?.listMark)
    .toBe('→');
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await expect.poll(() => items(page)).toEqual(['bullet 0', null]);
  expect(await said(page)).toEqual(['One\nTwo']);
  await undo(page);
  await expect.poll(() => items(page)).toEqual(['bullet 0', 'bullet 0']);
  await tap(page, 'Bulleted list');
  await expect.poll(() => items(page)).toEqual([null, null]);
});

test('Hebrew runs from the right: the caret goes left as it is typed, a press and an arrow find its letters', async ({
  page,
}) => {
  const id = await textThere(page, {
    text: 'שלום עולם',
    fit: 'wrap',
    size: 10,
    placement: { x: 0.1, y: 0.2, width: 0.8, height: 0.5, rotation: 0 },
  });
  await call(page, 'select', { photoId: null, id });
  await drawn(page);
  // On its right: 90% of 1200 px.
  await press(page, [1070, 200]);
  await expect.poll(() => caretAt(page)).toBe(0);
  const right = (await caret(page))?.x ?? 0;
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => caretAt(page)).toBe(1);
  expect((await caret(page))?.x ?? 0).toBeLessThan(right);
  await page.keyboard.press('End');
  await expect.poll(() => caretAt(page)).toBe(9);
  const left = (await caret(page))?.x ?? 0;
  await page.keyboard.type(' abc');
  await expect.poll(() => said(page)).toEqual(['שלום עולם abc']);
  await expect.poll(async () => (await caret(page))?.at).toBe(13);
  expect(left).toBeLessThan(right);
  await page.keyboard.press('Shift+Home');
  await expect.poll(() => picked(page)).toBe('0-13');
  // From the left, as told, and back to by its letters.
  await tap(page, 'From the left');
  await expect
    .poll(async () => (await texts(page))[0].values.direction)
    .toBe('ltr');
  await tap(page, 'From the left');
  await expect
    .poll(async () => (await texts(page))[0].values.direction)
    .toBe('auto');
});
