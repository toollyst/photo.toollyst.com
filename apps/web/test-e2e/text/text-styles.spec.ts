import type { Page } from '@playwright/test';
import { start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { pickStep } from '../screens/column';
import { blank } from '../selection/area-draw';
import { at, drawn, field, SIZE, texts, textThere, undo } from './typing';

/*
 * Named styles of text by hand (docs/build/items/S-62.md): made from how a
 * text looks, put on others as big, changed for all of them at once, and what
 * was changed by hand said in words.
 */

test.beforeEach(async ({ page }) => {
  await start(page);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
});

const chooser = (page: Page, name: string) =>
  ui(page).column.getByRole('button', { name: `Style: ${name}`, exact: true });
const choose = async (page: Page, now: string, item: string) => {
  await chooser(page, now).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
};
const differs = (page: Page) => page.locator('[data-style-differs]');
const size = (page: Page) =>
  ui(page)
    .column.getByRole('spinbutton', { name: 'Size', exact: true })
    .first();

test('a style made from a title makes another text the same, and changes both', async ({
  page,
}) => {
  const title = await textThere(page, {
    text: 'Autumn',
    size: 12,
    color: '#aa0000',
    fit: 'wrap',
    placement: { x: 0.05, y: 0.05, width: 0.6, height: 0.2, rotation: 0 },
  });
  // One that fills its box, its letters as big as that makes them.
  const other = await textThere(page, {
    text: 'Winter',
    color: '#000000',
    fit: 'fill',
    placement: { x: 0.05, y: 0.6, width: 0.2, height: 0.1, rotation: 0 },
  });
  await pickStep(page, title);
  await drawn(page);
  const before = await undos(page);
  await choose(page, 'None', 'New style from this');
  const name = ui(page).column.getByRole('textbox', {
    name: 'Name of the style',
  });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Style 1');
  await name.fill('Title');
  await name.press('Enter');
  await expect(chooser(page, 'Title')).toBeVisible();
  await expect(size(page)).toHaveValue('96');
  await expect(differs(page)).toHaveCount(0);

  await pickStep(page, other);
  await choose(page, 'None', 'Title');
  await expect(chooser(page, 'Title')).toBeVisible();
  await expect(size(page)).toHaveValue('96');
  await expect(differs(page)).toHaveCount(0);

  // By hand: bigger and blue, and said so.
  await size(page).fill('120');
  await size(page).press('Enter');
  await expect(differs(page)).toContainText('Changed here: Size');
  const changes = await undos(page);
  await differs(page).getByRole('button', { name: 'Change the style' }).click();
  await expect(differs(page)).toHaveCount(0);
  expect(await undos(page)).toBe(changes + 1);
  await pickStep(page, title);
  await expect(size(page)).toHaveValue('120');
  await expect(chooser(page, 'Title')).toBeVisible();
  await expect(differs(page)).toHaveCount(0);
  // One Undo, both as they were: Photoshop's stays changed.
  await undo(page);
  await pickStep(page, title);
  await expect(size(page)).toHaveValue('96');

  // Back to the style from what was changed.
  await size(page).fill('40');
  await size(page).press('Enter');
  await differs(page)
    .getByRole('button', { name: 'Back to the style' })
    .click();
  await expect(size(page)).toHaveValue('96');
  await expect(differs(page)).toHaveCount(0);

  await choose(page, 'Title', 'Delete the style');
  await expect(chooser(page, 'None')).toBeVisible();
  await expect(size(page)).toHaveValue('96');
  expect(await undos(page)).toBeGreaterThan(before);
});

test('a style of the letters picked goes on others, whatever text they are in', async ({
  page,
}) => {
  const put = (text: string, y: number, more = {}) =>
    textThere(page, {
      text,
      size: 12,
      fit: 'wrap',
      placement: { x: 0.05, y, width: 0.8, height: 0.2, rotation: 0 },
      ...more,
    });
  const other = await put('cold winter', 0.6, { font: 'serif' });
  await put('warm autumn', 0.05, {
    runs: [{ start: 0, end: 4, color: '#cc0000', underline: true }],
  });
  await drawn(page);
  const pickFirst = async (y: number) => {
    await page.mouse.dblclick(...(await at(page, [120, y])));
    await expect(field(page)).toBeFocused();
    await page.mouse.dblclick(...(await at(page, [120, y])));
    await expect(page.locator('[data-letters-picked="0-4"]')).toBeAttached();
  };
  await pickFirst(90);
  await choose(page, 'None', 'New style from this');
  await page.keyboard.press('Enter');
  await expect(chooser(page, 'Style 1')).toBeVisible();
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await pickStep(page, other);
  await pickFirst(530);
  await choose(page, 'None', 'Style 1');
  await expect(chooser(page, 'Style 1')).toBeVisible();
  const own = (await texts(page))[0];
  expect(own.values.font).toBe('serif');
  expect(own.runs).toEqual([
    {
      start: 0,
      end: 4,
      color: '#cc0000',
      underline: true,
      characterStyle: expect.any(String),
    },
  ]);
});
