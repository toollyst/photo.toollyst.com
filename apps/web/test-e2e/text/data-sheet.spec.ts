import type { Page } from '@playwright/test';

import { addLayer, box, near, newCanvas, start, undo } from '../engine/agent';
import { expect, expectNoCutText, settle, solidPhoto, test } from '../fixtures';
import {
  exportAll,
  openFeature,
  pasteText,
  picturesIn,
  rename,
  selectPhoto,
} from './versions';

/* A design filled from a spreadsheet, a file a row (docs/build/items/S-72.md). */

const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const WHITE = [255, 255, 255];

/** A card: a title, a green badge on its right edge, and a picture on its left. */
async function card(page: Page, path = '/') {
  await start(page, path);
  const id = await newCanvas(page, 400, 200, '#ffffff', 'Card');
  const picture = await addLayer(page, 'layer:image', {
    photos: [],
    fit: 'stretch',
    placement: box(0, 0, 0.25, 1),
  });
  const badge = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#00ff00',
    placement: box(0.75, 0, 0.25, 1),
  });
  const title = await addLayer(page, 'layer:text', {
    text: 'Hello',
    position: 'free',
    placement: box(0.3, 0.4, 0.4, 0.2),
  });
  for (const [layer, name] of [
    [picture, 'Picture'],
    [badge, 'Badge'],
    [title, 'Title'],
  ] as const) {
    await rename(page, layer.layerId, name);
  }
  await page.keyboard.press('Escape');
  return id;
}

const dialog = (page: Page) =>
  page.locator('[data-slot="dialog-content"]').filter({
    has: page.locator('[data-sheet]'),
  });
const goes = (page: Page, column: string) =>
  dialog(page).getByRole('combobox', { name: `Where ${column} goes` });
const row = (page: Page, number: number) =>
  dialog(page).locator(`[data-row="${number}"]`);
const says = (page: Page) => dialog(page).locator('[data-sheet-says]');

async function open(page: Page) {
  await selectPhoto(page);
  await openFeature(page, 'data-sets');
  await expect(dialog(page)).toBeVisible();
}

/** Drops files on the window. */
const drop = (
  page: Page,
  files: { name: string; mimeType: string; buffer: Buffer }[],
) =>
  dialog(page)
    .locator('[data-sheet]')
    .evaluate(
      (element, files) => {
        const data = new DataTransfer();
        for (const { name, type, base64 } of files) {
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          data.items.add(new File([bytes], name, { type }));
        }
        element.dispatchEvent(
          new DragEvent('drop', {
            dataTransfer: data,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      files.map(({ name, mimeType, buffer }) => ({
        name,
        type: mimeType,
        base64: buffer.toString('base64'),
      })),
    );

const SHEET =
  'file\tTitle\tBadge\tPicture\n' +
  'seoul\tSeoul\tyes\tred.png\n' +
  'busan\tBusan\tno\tred.png\n' +
  'jeju\tA title so very long that nobody could ever read all of it on a card this small, wherever it was\tmaybe\tblue.png';

test('pasted, its columns go to the layers of their names; what won’t come out is told; a file a row', async ({
  page,
}) => {
  await card(page);
  await open(page);
  await expect(dialog(page)).toContainText(
    'Copy cells from a spreadsheet and paste them here',
  );
  await pasteText(page, SHEET);
  await expect(goes(page, 'Title')).toHaveValue(/^text /);
  await expect(goes(page, 'Badge')).toHaveValue(/^visibility /);
  await expect(goes(page, 'Picture')).toHaveValue(/^picture /);
  await expect(goes(page, 'file')).toHaveValue('');
  // No picture is there, and one row says neither yes nor no, in letters far too small.
  await expect(says(page)).toHaveText('3 rows won’t come out as they say');
  await expect(row(page, 3).locator('[data-problem]')).toHaveCount(3);
  await expect(
    row(page, 3).getByRole('button', { name: /% as large as in the design$/ }),
  ).toBeVisible();

  await drop(page, [solidPhoto('red.png', 20, 20, [255, 0, 0])]);
  await expect(dialog(page)).toContainText('1 picture added');
  await expect(says(page)).toHaveText('1 row won’t come out as it says');
  await dialog(page).getByRole('button', { name: 'Only these' }).click();
  await expect(dialog(page).locator('[data-row]')).toHaveCount(1);
  await dialog(page).getByRole('button', { name: 'Only these' }).click();

  // Mended where it is seen.
  await row(page, 3)
    .getByRole('button', { name: /^Badge, maybe/ })
    .click();
  await row(page, 3)
    .getByRole('button', { name: /^Badge, maybe/ })
    .click();
  await page.keyboard.type('yes');
  await page.keyboard.press('Enter');
  await row(page, 3)
    .getByRole('button', { name: /^Title/ })
    .press('Enter');
  await page.keyboard.type('Jeju');
  await page.keyboard.press('Enter');
  await row(page, 3)
    .getByRole('button', { name: /^Picture, blue.png/ })
    .press('F2');
  await page.keyboard.type('red');
  await page.keyboard.press('Enter');
  await expect(says(page)).toHaveText('Every row has what it says');

  await dialog(page).getByRole('button', { name: 'Make 3 pictures…' }).click();
  const files = await picturesIn(page, await exportAll(page, 3), [
    [0.1, 0.1],
    [0.9, 0.1],
  ]);
  const made = Object.entries(files).map(([name, { pixels }]) => [
    name.replace(/\.\w+$/, ''),
    near(pixels[0], RED, 8),
    near(pixels[1], GREEN, 8) || (near(pixels[1], WHITE, 4) ? 'none' : '?'),
  ]);
  expect(made).toEqual([
    ['seoul', true, true],
    ['busan', true, 'none'],
    ['jeju', true, true],
  ]);
});

test('a column goes where it is sent; what the files are called by; it is there again after', async ({
  page,
}) => {
  await card(page);
  await open(page);
  await pasteText(page, 'name;city\nKim;Seoul\nLee;Busan');
  await expect(says(page)).toHaveText(
    'Say which layer each column goes to, over the column.',
  );
  await expect(
    dialog(page).getByRole('button', { name: 'Make 2 pictures…' }),
  ).toBeDisabled();
  await goes(page, 'city').selectOption({ label: 'Title' });
  await expect(says(page)).toHaveText('Every row has what it says');
  const picture = dialog(page).locator('[data-row-picture]');
  await expect(picture).toContainText('Kim');
  await dialog(page)
    .getByRole('combobox', { name: 'Files are called by' })
    .selectOption({ label: 'city' });
  await expect(picture).toContainText('Seoul');
  // ↓ looks at the next.
  await row(page, 1).getByRole('button').first().press('ArrowDown');
  await expect(picture).toContainText('Busan');
  await dialog(page)
    .getByRole('button', { name: 'Close', exact: true })
    .last()
    .click();
  await expect(dialog(page)).toBeHidden();

  // Kept with the photo: an undo takes the name back, a window opened again has it all.
  await undo(page);
  await openFeature(page, 'data-sets');
  await expect(picture).toContainText('Kim');
  await expect(goes(page, 'city')).toHaveValue(/^text /);
  await dialog(page)
    .getByRole('button', { name: 'Take the sheet off' })
    .click();
  await expect(dialog(page)).toContainText('Copy cells from a spreadsheet');
});

test('a file as Korean Excel saves it, and a workbook that is not one', async ({
  page,
}) => {
  await card(page);
  await open(page);
  // "Title,도시\r\n서울,가" in CP949.
  const cp949 = Buffer.from([
    0x54, 0x69, 0x74, 0x6c, 0x65, 0x2c, 0xb5, 0xb5, 0xbd, 0xc3, 0x0d, 0x0a,
    0xbc, 0xad, 0xbf, 0xef, 0x2c, 0xb0, 0xa1,
  ]);
  await drop(page, [{ name: '표.csv', mimeType: 'text/csv', buffer: cp949 }]);
  await expect(dialog(page).locator('[data-column-of="도시"]')).toBeVisible();
  await expect(row(page, 1)).toContainText('서울');
  await drop(page, [
    { name: 'a.xlsx', mimeType: '', buffer: Buffer.from('PK') },
  ]);
  await expect(
    page.getByText('Copy the cells and paste them here'),
  ).toBeVisible();
});

test('a hundred rows make a hundred files, and stop when told to; the window never waits', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await card(page);
  await open(page);
  const rows = Array.from(
    { length: 100 },
    (_, i) =>
      `n${String(i + 1).padStart(3, '0')}\tRow ${i + 1}\t${i % 2 ? 'yes' : 'no'}`,
  );
  await pasteText(page, `file\tTitle\tBadge\n${rows.join('\n')}`);
  await expect(says(page)).toHaveText('Every row has what it says');
  // Only those on the screen are there.
  expect(await dialog(page).locator('[data-row]').count()).toBeLessThan(40);
  await dialog(page)
    .getByRole('button', { name: 'Make 100 pictures…' })
    .click();
  await page.evaluate(() => {
    const long: number[] = [];
    Object.assign(window, { __long: long });
    new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) long.push(duration);
    }).observe({ entryTypes: ['longtask'] });
  });
  const files = await picturesIn(page, await exportAll(page, 100), []);
  expect(Object.keys(files)).toHaveLength(100);
  expect(Object.keys(files)[99]).toMatch(/^n100\./);
  const long = await page.evaluate(
    () => (window as unknown as { __long: number[] }).__long,
  );
  // None on a machine by itself; a busy one gets some slack.
  expect(Math.max(0, ...long)).toBeLessThan(200);

  await open(page);
  await dialog(page)
    .getByRole('button', { name: 'Make 100 pictures…' })
    .click();
  const exports = page
    .locator('[data-slot="dialog-content"]')
    .filter({ has: page.getByRole('heading', { name: 'Export' }) });
  await exports.getByRole('button', { name: 'Export 100 photos' }).click();
  await expect(page.getByText(/^[1-9]\d? of 100$/)).toBeVisible({
    timeout: 20_000,
  });
  // By its key: a press waits for the notice to come to rest, by when a fast
  // machine has made them all.
  await page.getByRole('button', { name: 'Stop' }).press('Enter');
  await expect(page.getByText('Exporting…')).toBeHidden();
  await settle(page);
});

test('in Korean nothing of it is cut, at the narrowest too', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await card(page, '/ko');
  await page
    .getByRole('navigation', { name: '레이어' })
    .getByRole('button', { name: '사진', exact: true })
    .click();
  await page.getByRole('button', { name: '모든 기능' }).click();
  await page.locator('[data-feature="data-sets"]').click();
  await expectNoCutText(page);
  await pasteText(page, SHEET);
  await expect(says(page)).toHaveText('표대로 나오지 않는 줄 3개');
  await expectNoCutText(page);
});
