import type { Page } from '@playwright/test';
import { penOn, undo } from '../design/pen';
import { drawnNow } from '../design/three-d';
import { colorsAt, start } from '../engine/agent';
import { expect, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { addByTyping } from '../screens/add-sheet';
import {
  act,
  cell,
  dataNow,
  graphNow,
  kindButton,
  pasteText,
  sheet,
  withGraph,
} from './graph';

/*
 * A graph made and changed by hand: its kinds, and its numbers in a sheet
 * (docs/build/items/S-59.md).
 */

const COFFEE =
  '\tCoffee\tTea\nJan\t1,200\t850\nFeb\t1,810\t930\nMar\t1,450\t1,240';

async function open(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
}

test('from the Add sheet: a graph whose kinds are drawn of its own numbers', async ({
  page,
}) => {
  await open(page);
  await addByTyping(page, 'chart');
  await expect(kindButton(page, 'column')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const before = await undos(page);
  await kindButton(page, 'pie').click();
  await expect.poll(async () => (await graphNow(page)).graph).toBe('pie');
  expect(await undos(page)).toBe(before + 1);
  // Its tiles are pictures of the sheet: another number is another picture.
  const picture = () => kindButton(page, 'line').locator('path').first();
  const was = await picture().getAttribute('d');
  await cell(page, 0, 0).fill('400');
  await expect.poll(() => picture().getAttribute('d')).not.toBe(was);
});

test('a cell typed in changes the graph as it is typed, one undo; the arrows, Enter and Tab go round', async ({
  page,
}) => {
  await open(page);
  await withGraph(page);
  const before = await undos(page);
  await cell(page, 0, 0).click();
  await page.keyboard.type('40');
  await expect.poll(async () => (await dataNow(page))[1][1]).toBe('40');
  expect(await undos(page)).toBe(before + 1);
  await page.keyboard.press('Enter');
  await expect(cell(page, 1, 0)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, 1, 1)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(cell(page, 1, 0)).toBeFocused();
  // Up to the names: a year typed there is a name still.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(cell(page, -1, 0)).toBeFocused();
  await page.keyboard.type('2030');
  await expect.poll(async () => (await dataNow(page))[0][1]).toBe('"2030"');
  await expect(cell(page, -1, 0)).toHaveValue('2030');
  await undo(page);
  await expect(cell(page, -1, 0)).toHaveValue('2025');

  // Past the last row and series, typing adds them.
  await cell(page, 4, 0).click();
  await page.keyboard.type('30');
  await expect(cell(page, 5, 0)).toBeVisible();
  await cell(page, -1, 2).click();
  await page.keyboard.type('2027');
  await expect.poll(async () => (await dataNow(page))[0].length).toBe(4);
  expect(await dataNow(page)).toHaveLength(6);
});

test('a table from a spreadsheet takes the sheet’s place, and series keep their colors', async ({
  page,
}) => {
  await open(page);
  await withGraph(page, { colors: '#aa0000 #00aa00', legend: 'none' });
  await cell(page, 0, 0).click();
  await pasteText(page, COFFEE);
  await expect(cell(page, -1, 0)).toHaveValue('Coffee');
  await expect(cell(page, 1, 0)).toHaveValue('1,810');
  await expect(cell(page, 3, 0)).toHaveValue('');
  expect((await graphNow(page)).colors).toBe('#aa0000 #00aa00');

  // Moved to the right, Coffee is green's right and red still.
  await cell(page, 0, 0).click();
  await act(page, 'series-right');
  await expect(cell(page, -1, 1)).toHaveValue('Coffee');
  expect((await graphNow(page)).colors).toBe('#00aa00 #aa0000');
  await act(page, 'series-before');
  await expect(cell(page, -1, 1)).toHaveValue('');
  await expect(cell(page, -1, 2)).toHaveValue('Coffee');
  await act(page, 'series-out');
  expect((await graphNow(page)).colors).toBe('#00aa00 #aa0000');

  await cell(page, 0, 0).click();
  await act(page, 'row-down');
  await expect(cell(page, 0, -1)).toHaveValue('Feb');
  await act(page, 'row-out');
  await expect(cell(page, 1, -1)).toHaveValue('Mar');
  await act(page, 'turn');
  await expect(cell(page, -1, 0)).toHaveValue('Feb');
  await expect(cell(page, 1, -1)).toHaveValue('Coffee');
  await undo(page);
  await expect(cell(page, -1, 0)).toHaveValue('Tea');

  // A color from its dot.
  await sheet(page).getByRole('button', { name: 'Color of series 1' }).click();
  const hex = page.getByRole('textbox', { name: /hex/i });
  await hex.fill('#112233');
  await hex.press('Enter');
  await expect
    .poll(async () => (await graphNow(page)).colors)
    .toBe('#112233 #aa0000');
});

test('cells picked together are copied, cleared and pasted elsewhere', async ({
  page,
}) => {
  await open(page);
  await withGraph(page);
  await cell(page, 0, 0).click();
  await cell(page, 1, 1).click({ modifiers: ['Shift'] });
  const copied = await page.evaluate(() => {
    const data = new DataTransfer();
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('copy', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
    return data.getData('text/plain');
  });
  expect(copied).toBe('12\t15\n18\t21');
  await page.keyboard.press('Delete');
  await expect(cell(page, 1, 1)).toHaveValue('');
  await cell(page, 2, 0).click();
  await pasteText(page, copied);
  await expect(cell(page, 3, 1)).toHaveValue('21');
});

test('opened large it is over the stage’s foot, and closes with its graph', async ({
  page,
}) => {
  await open(page);
  await withGraph(page);
  await ui(page).column.locator('[data-sheet-large]').click();
  const large = page.getByRole('dialog', { name: 'Graph data' });
  await expect(large).toBeVisible();
  await large.locator('[data-cell="0:0"]').fill('99');
  await expect.poll(async () => (await dataNow(page))[1][1]).toBe('99');
  await page.keyboard.press('Escape');
  await expect(large).toHaveCount(0);
});

test('thousands of rows: only those in sight are there, and one is typed in', async ({
  page,
}) => {
  await open(page);
  const rows = Array.from({ length: 5000 }, (_, i) => `r${i}\t${i % 97}`);
  await withGraph(page, { graph: 'line', data: `\tA\n${rows.join('\n')}` });
  expect(await sheet(page).locator('input').count()).toBeLessThan(120);
  await sheet(page).evaluate((own) => {
    own.scrollTop = own.scrollHeight;
  });
  await expect(cell(page, 4999, -1)).toHaveValue('r4999');
  await cell(page, 4999, 0).fill('500');
  await expect.poll(async () => (await dataNow(page))[5000][1]).toBe('500');
  await drawnNow(page);
  const [[r]] = await colorsAt(page, [[0.21, 0.21]]);
  expect(r).toBeGreaterThan(250);
});
