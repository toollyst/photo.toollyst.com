import type { Page } from '@playwright/test';

import { call, exported, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { press, said, textOn, texts, textThere, undo } from './typing';

/*
 * Letters that are on no key, put in a text by hand (docs/build/items/
 * N-28.md): those of its font, spaces and breaks by their names, words that
 * stand for its own. The font of every Google family here has A–Z, a–z and
 * 0–9.
 */

test.beforeEach(async ({ page }) => {
  await start(page);
  await textOn(page);
});

const picker = (page: Page) => ui(page).column.locator('[data-letter-picker]');
const openPicker = (page: Page) =>
  ui(page)
    .column.getByRole('button', { name: 'Letters of the font', exact: true })
    .click();
const letter = (page: Page, name: string) =>
  picker(page).getByRole('button', { name, exact: true });

test('the letters of the font, all it has: one pressed goes where the caret is', async ({
  page,
}) => {
  const id = await textThere(page, {
    text: 'ab',
    font: 'g:Inter',
    fit: 'wrap',
    size: 10,
    placement: { x: 0.1, y: 0.2, width: 0.8, height: 0.5, rotation: 0 },
  });
  await call(page, 'select', { photoId: null, id });
  await openPicker(page);
  await expect(picker(page).locator('[data-font-letters]')).toHaveAttribute(
    'data-font-letters',
    '62',
  );
  await letter(page, 'Q U+0051').click();
  await expect.poll(() => said(page)).toEqual(['abQ']);
  await picker(page)
    .getByRole('combobox', { name: 'Which letters' })
    .selectOption({ label: 'Numbers' });
  await expect(picker(page).locator('[data-font-letters]')).toHaveAttribute(
    'data-font-letters',
    '10',
  );
  await press(page, [300, 200]);
  await page.keyboard.press('Home');
  await letter(page, '7 U+0037').click();
  await expect.poll(() => said(page)).toEqual(['7abQ']);
  // The keyboard is in the text still, after the letter.
  await page.keyboard.type('x');
  await expect.poll(() => said(page)).toEqual(['7xabQ']);
  // Put in last, it is at hand.
  await expect(
    picker(page)
      .getByRole('toolbar', { name: 'Put in last' })
      .getByRole('button'),
  ).toHaveCount(2);
  await picker(page)
    .getByRole('combobox', { name: 'Spaces and breaks' })
    .selectOption({ label: 'No-break space' });
  await expect.poll(() => said(page)).toEqual(['7x\u00a0abQ']);
});

test('spaces and breaks show where they are while they are asked for', async ({
  page,
}) => {
  await press(page, [300, 200]);
  await page.keyboard.type('a b');
  await page.keyboard.press('Enter');
  await page.keyboard.type('c');
  const shown = page.locator('[data-hidden-letters]');
  await expect(shown).toHaveCount(0);
  const toggle = ui(page).column.getByRole('button', {
    name: 'Show spaces and breaks',
  });
  await toggle.click();
  await expect(shown).toHaveAttribute('data-hidden-letters', '2');
  await page.keyboard.type(' d');
  await expect(shown).toHaveAttribute('data-hidden-letters', '3');
  await toggle.click();
  await expect(shown).toHaveCount(0);
});

test('words that stand for its own fill the box, and no more; one undo', async ({
  page,
}) => {
  const box = { x: 0.1, y: 0.2, width: 0.4, height: 0.3, rotation: 0 };
  const id = await textThere(page, {
    text: 'Your text',
    fit: 'wrap',
    size: 4,
    placement: box,
  });
  await call(page, 'select', { photoId: null, id });
  await ui(page)
    .column.getByRole('button', { name: 'Change the words' })
    .click();
  await page.getByRole('menuitem', { name: 'Fill with Latin words' }).click();
  await expect.poll(async () => (await said(page))[0]).toMatch(/^Lorem ipsum/);
  const [{ text, values }] = await texts(page);
  expect(text.split(' ').length).toBeGreaterThan(20);
  expect(values.placement).toMatchObject({ height: box.height });
  await undo(page);
  await expect.poll(() => said(page)).toEqual(['Your text']);
});

test('a photo with a font this device hasn’t says which, and another is picked for all its texts', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      queryLocalFonts: async () => [
        {
          postscriptName: 'Here-Regular',
          fullName: 'Here',
          family: 'Here',
          style: 'Regular',
        },
      ],
    });
  });
  for (const text of ['One', 'Two']) {
    await textThere(page, { text, font: 'l:GoneSans-Bold', fit: 'wrap' });
  }
  const project = await exported(page, { format: 'project' });
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a photo' }).first().click();
  await (await chooser).setFiles([
    {
      name: project.name,
      mimeType: project.mimeType,
      buffer: project.bytes,
    },
  ]);
  const toast = page.locator('[data-slot="toast"]').filter({
    hasText: 'A font of this photo isn’t on this device',
  });
  await expect(toast).toContainText('GoneSans-Bold');
  await toast.getByRole('button', { name: 'Pick others' }).click();
  const words = page.locator('[data-find-words="fonts"]');
  await expect(words.locator('[data-font-missing]')).toHaveText(
    'Not on this device: GoneSans-Bold',
  );
  await words.getByRole('button', { name: /^Font: / }).click();
  await page.getByRole('combobox', { name: 'Search fonts' }).fill('mono');
  await page.getByRole('option').first().click();
  await expect
    .poll(async () => (await texts(page)).map(({ values }) => values.font))
    .toEqual(['mono', 'mono']);
  await expect(words.locator('[data-font-missing]')).toHaveCount(0);
});
