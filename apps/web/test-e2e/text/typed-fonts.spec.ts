import { variableFontFile } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { call, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
  ui,
} from '../fixtures';
import { undos } from '../masks/mask';
import {
  at,
  drawn,
  field,
  press,
  said,
  textOn,
  texts,
  textThere,
} from './typing';

/*
 * How letters look, by hand (docs/build/items/S-60.md): fonts found and put
 * on, a variable font's axes, tab stops on their ruler, and letters moved one
 * by one.
 */

/** Google's own list as it is served, a few of its families in it. */
const FAMILIES = [
  ['DM Serif Display', 'serif', ['latin'], ['regular', 'italic']],
  ['Nanum Myeongjo', 'serif', ['korean', 'latin'], ['regular', '700', '800']],
  ['Zen Dots', 'display', ['latin'], ['regular']],
  ...Array.from(
    { length: 1500 },
    (_, i) =>
      [`Family ${i}`, 'sans-serif', ['latin'], ['regular', '700']] as const,
  ),
].map(([family, category, subsets, variants]) => ({
  family,
  category,
  subsets,
  variants,
}));

test.beforeEach(async ({ page }) => {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/google-font-metadata@*/**', (route) =>
      route.fulfill({
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(FAMILIES),
      }),
    );
  // The stand-in isn't the file the app checks for: its sum is said to be.
  await page.addInitScript(
    (length) => {
      const digest = crypto.subtle.digest.bind(crypto.subtle);
      const sum =
        '2a6c23d5711386e9dd9c756a3c12f863b2f4056036614367646b6998c66c1f4e';
      crypto.subtle.digest = async (how, data) =>
        data.byteLength === length
          ? Uint8Array.from(sum.match(/../g) ?? [], (hex) =>
              Number.parseInt(hex, 16),
            ).buffer
          : digest(how, data);
    },
    Buffer.byteLength(JSON.stringify(FAMILIES)),
  );
  await start(page);
});

const fontNow = async (page: Page) => (await texts(page))[0].values.font;
const search = (page: Page) =>
  page.getByRole('combobox', { name: 'Search fonts' });
const options = (page: Page) => page.getByRole('option');

async function withText(page: Page, values: object = {}) {
  await textOn(page);
  await page.keyboard.press('Escape');
  const id = await textThere(page, {
    text: 'Hello 가을',
    placement: { x: 0.25, y: 0.3, width: 0.5, height: 0.2, rotation: 0 },
    ...values,
  });
  await call(page, 'select', { photoId: null, id });
  await drawn(page);
  return id;
}

test('a font is found among all of Google’s, by name, by kind and by whose letters it has', async ({
  page,
}) => {
  await withText(page, { text: 'Hello' });
  const { column } = ui(page);
  await column.getByRole('button', { name: /^Font: / }).click();
  await expect(search(page)).toBeFocused();
  // All of them are in the list; only those in view are on the page.
  await expect
    .poll(() =>
      page
        .locator('[data-font-list] > div')
        .evaluate((list) => list.clientHeight),
    )
    .toBeGreaterThan(1500 * 40);
  expect(await options(page).count()).toBeLessThan(40);
  await expectNoCutText(page, 'fonts');
  await search(page).fill('zen');
  await expect(options(page)).toHaveCount(1);
  await options(page).first().click();
  await expect.poll(() => fontNow(page)).toBe('g:Zen Dots');
  await search(page).fill('나눔명조');
  await expect(options(page).first()).toContainText('Nanum Myeongjo');
  await search(page).fill('no such font');
  await expect(page.getByText('No font by that name.')).toBeVisible();
  await search(page).fill('');
  // By its kind and its letters.
  await page.getByRole('combobox', { name: 'Letters it has' }).click();
  await page.getByRole('option', { name: 'Korean' }).click();
  await page.getByRole('combobox', { name: 'Kind of font' }).click();
  await page
    .locator('[data-slot="select-item"]')
    .filter({ hasText: /^Serif$/ })
    .click();
  await expect(page.locator('[data-font="g:Nanum Myeongjo"]')).toBeVisible();
  await expect(page.locator('[data-font="g:Family 1"]')).toHaveCount(0);
});

test('the arrows put one font after another on the photo; a star keeps one', async ({
  page,
}) => {
  await withText(page, { text: 'Hello' });
  const { column } = ui(page);
  await column.getByRole('button', { name: /^Font: / }).click();
  await search(page).fill('family 12');
  await expect(options(page).first()).toBeVisible();
  const before = await undos(page);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => fontNow(page)).toMatch(/^g:Family 12/);
  const first = await fontNow(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(() => fontNow(page)).not.toBe(first);
  const last = await fontNow(page);
  await page.waitForTimeout(300);
  expect(await fontNow(page)).toBe(last);
  // Tried one after another, they are one Undo.
  expect(await undos(page)).toBe(before + 1);
  const row = page.locator(`[data-font="${last}"]`);
  await row.hover();
  await row.locator('..').getByRole('button', { name: 'Star' }).click();
  await page.keyboard.press('Escape');
  await expect(search(page)).toBeHidden();
  await column.getByRole('button', { name: /^Font: / }).click();
  await page
    .getByRole('toolbar', { name: 'Fonts from' })
    .getByRole('button', { name: 'Starred' })
    .click();
  await expect(options(page)).toHaveCount(1);
  await expect(options(page)).toHaveAttribute('data-font', String(last));
});

test('letters picked get a font of their own, the rest keep theirs', async ({
  page,
}) => {
  await withText(page);
  const { column } = ui(page);
  await press(page, [420, 320], 2);
  await expect(field(page)).toBeFocused();
  await column.getByRole('button', { name: /^Font: / }).click();
  await search(page).fill('dm serif');
  await options(page).first().click();
  await expect
    .poll(async () => (await texts(page))[0].runs)
    .toMatchObject([{ start: 0, end: 5, font: 'g:DM Serif Display' }]);
  expect(await fontNow(page)).toBe('sans');
  await page.keyboard.press('Escape');
  // Out of the list, the keyboard is in the text again.
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('Howdy');
  await expect.poll(() => said(page)).toEqual(['Howdy 가을']);
});

test('without the list the fonts offered first are there, and it says so', async ({
  page,
  consoleErrors,
}) => {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/google-font-metadata@*/**', (route) =>
      route.abort(),
    );
  await withText(page, { text: 'Hello' });
  await ui(page)
    .column.getByRole('button', { name: /^Font: / })
    .click();
  await expect(
    page.getByText('The rest of Google’s fonts need a connection.'),
  ).toBeVisible();
  await search(page).fill('dm serif');
  await expect(options(page).first()).toContainText('DM Serif Display');
  // The browser says it: nothing else went wrong.
  expect(
    consoleErrors.splice(0).filter((said) => !said.includes('google-font')),
  ).toEqual([]);
});

test('a font file added is put on, and its axes set by their lines', async ({
  page,
}) => {
  await withText(page, { text: 'III', weight: 400 });
  const { column } = ui(page);
  await column.getByRole('button', { name: /^Font: / }).click();
  await page.locator('[data-font-picker] input[type="file"]').setInputFiles({
    name: 'Stand In Variable.ttf',
    mimeType: 'font/ttf',
    buffer: Buffer.from(variableFontFile()),
  });
  await expect.poll(() => fontNow(page)).toMatch(/^a:/);
  await page.keyboard.press('Escape');
  const axes = column.locator('[data-font-axes]');
  await expect(axes).toBeVisible();
  await axes.getByRole('combobox', { name: 'Shape of the font' }).click();
  await page.getByRole('option', { name: 'Bold' }).click();
  const varied = async () => (await texts(page))[0].values.variations;
  await expect.poll(varied).toBe('"wght" 700');
  await axes.getByRole('spinbutton', { name: 'Weight' }).fill('850');
  await page.keyboard.press('Enter');
  await expect.poll(varied).toBe('"wght" 850');
  await expect(
    axes.getByRole('combobox', { name: 'Shape of the font' }),
  ).toContainText('Your own');
  await expectNoHorizontalOverflow(page);
});

test('tab stops on the ruler: put, dragged, of another kind, filled, dropped', async ({
  page,
}) => {
  await textOn(page);
  await press(page, [200, 200]);
  await page.keyboard.type('Tea');
  await page.keyboard.press('Tab');
  await page.keyboard.type('4.50\nCake');
  await page.keyboard.press('Tab');
  await page.keyboard.type('12.00');
  await expect.poll(() => said(page)).toEqual(['Tea\t4.50\nCake\t12.00']);
  await page.keyboard.press('ControlOrMeta+a');
  await drawn(page);
  const ruler = page.locator('[data-tab-ruler]');
  await expect(ruler).toBeVisible();
  const box = await ruler.boundingBox();
  if (!box) throw new Error('no ruler');
  const y = box.y + box.height / 2;

  const stops = async () => {
    const [{ runs, values }] = await texts(page);
    return JSON.stringify([values.tabStops, runs]);
  };
  const none = await stops();
  await page.mouse.click(box.x + box.width * 0.5, y);
  const stop = page.locator('[data-tab-stop]');
  await expect(stop).toHaveCount(1);
  const first = Number(await stop.getAttribute('data-tab-stop'));
  expect(first).toBeGreaterThan(0);
  await expect.poll(stops).not.toBe(none);
  const own = await stop.boundingBox();
  if (!own) throw new Error('no stop');
  const before = await undos(page);
  await page.mouse.move(own.x + own.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(own.x + 80, y, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => Number(await stop.getAttribute('data-tab-stop')))
    .toBeGreaterThan(first);
  expect(await undos(page)).toBe(before + 1);
  const tabs = ui(page).column.getByRole('region', { name: 'Tab stops' });
  await tabs
    .getByRole('button', { name: 'Decimal points line up on the stop' })
    .click();
  await tabs
    .getByRole('textbox', { name: 'What fills the room before it' })
    .fill('.');
  await expect.poll(stops).toMatch(/decimal.*\./);
  // Both lines have it: they were both picked.
  await expect(stop).toHaveCount(1);
  // Off the ruler, it goes.
  const there = await stop.boundingBox();
  if (!there) throw new Error('no stop');
  await page.mouse.move(there.x + there.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(there.x + 10, y - 90, { steps: 6 });
  await page.mouse.up();
  await expect(stop).toHaveCount(0);
  await expect(field(page)).toBeFocused();
});

test('one letter moved, turned and made bigger, the text still a text', async ({
  page,
}) => {
  await withText(page, { text: 'WMWM' });
  const { column } = ui(page);
  await column.getByRole('button', { name: 'Move letters one by one' }).click();
  await expect(page.getByLabel('Letters of the text')).toBeAttached();
  const before = await undos(page);
  const [x, y] = await at(page, [380, 320]);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 40, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('[data-letter]')).toHaveAttribute(
    'data-letter',
    '0',
  );
  await expect
    .poll(async () => (await texts(page))[0].runs[0]?.baselineShift)
    .toBeGreaterThan(5);
  expect(await undos(page)).toBe(before + 1);
  // The keys: the next letter, turned and bigger.
  await page.getByLabel('Letters of the text').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-letter]')).toHaveAttribute(
    'data-letter',
    '1',
  );
  await page.keyboard.press('Shift+Alt+ArrowLeft');
  await page.keyboard.press('Shift+Alt+ArrowUp');
  await expect
    .poll(async () => (await texts(page))[0].runs[1])
    .toMatchObject({ start: 1, end: 2 });
  const second = (await texts(page))[0].runs[1];
  expect(Math.abs(Number(second.rotation))).toBeCloseTo(10, 3);
  expect(Number(second.scale)).toBeCloseTo(110, 3);
  await column.getByRole('button', { name: 'As the rest' }).click();
  await expect
    .poll(async () => (await texts(page))[0].runs)
    .toMatchObject([{ start: 0, end: 1 }]);
  await expect.poll(async () => (await texts(page))[0].runs.length).toBe(1);
  expect(await said(page)).toEqual(['WMWM']);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'one letter');
});
