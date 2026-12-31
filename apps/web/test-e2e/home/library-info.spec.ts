import type { Page } from '@playwright/test';
import { lookOf } from '../color/look';
import { expect, test } from '../fixtures';
import { importDrawn, infoOf, libraryOf, withLibrary } from './library';

/*
 * What is said of Home's photos (docs/build/items/S-42.md): their texts and
 * keywords, when they were taken, and what is said again and again.
 */

const infoPanel = (page: Page) => {
  const panel = page.getByRole('complementary', { name: 'Information' });
  return {
    panel,
    field: (label: string) => panel.getByLabel(label, { exact: true }),
    keyword: panel.getByRole('combobox', { name: 'Keywords' }),
    keywords: panel.getByRole('list', { name: 'Keywords' }),
  };
};

const pick = async (page: Page, ...names: string[]) => {
  for (const name of names) {
    await libraryOf(page)
      .press(name)
      .click({ modifiers: ['ControlOrMeta'] });
  }
};

test('texts are said of one photo and of several, and stay', async ({
  page,
}) => {
  const { press } = await withLibrary(page, 40);
  await page.keyboard.press('i');
  const { panel, field } = infoPanel(page);
  await expect(panel.getByText('Select photos to see')).toBeVisible();
  await press('IMG_0039.jpg').focus();
  await expect(panel.getByRole('heading')).toHaveText('IMG_0039.jpg');
  await expect(panel).toContainText('FUJIFILM X-T5');
  await expect(panel).toContainText('5600 × 3730 px');
  await field('Title').fill('바다');
  await page.keyboard.press('Enter');
  // Several lines, and what is left typed is kept.
  await field('Description').fill('First line\nand a second');
  await press('IMG_0038.jpg').click({ modifiers: ['ControlOrMeta'] });
  await expect
    .poll(() => infoOf(page, 'kept-00039'))
    .toMatchObject({ title: '바다', caption: 'First line\nand a second' });
  expect(await infoOf(page, 'kept-00038')).toMatchObject({ title: null });

  await pick(page, 'IMG_0039.jpg');
  await expect(panel.getByRole('heading')).toHaveText('2 photos');
  await expect(field('Title')).toHaveValue('');
  await expect(field('Title')).toHaveAttribute('placeholder', 'They differ');
  // Gone through without a word typed, nothing changes.
  await field('Title').focus();
  await page.keyboard.press('Tab');
  await field('Copyright').fill('© 2026 Mina');
  await page.keyboard.press('Enter');
  for (const id of ['kept-00038', 'kept-00039']) {
    await expect
      .poll(() => infoOf(page, id))
      .toMatchObject({ copyright: '© 2026 Mina' });
  }
  expect(await infoOf(page, 'kept-00039')).toMatchObject({ title: '바다' });
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect
    .poll(() => infoOf(page, 'kept-00038'))
    .toMatchObject({ copyright: null });

  await page.reload();
  await press('IMG_0039.jpg').focus();
  await expect(field('Title')).toHaveValue('바다');
});

test('keywords go on from the ones there are, and from photos taken with these', async ({
  page,
}) => {
  const { press } = await withLibrary(page, 40);
  await page.keyboard.press('i');
  const { panel, keyword, keywords } = infoPanel(page);
  await press('IMG_0039.jpg').focus();
  await expect(keywords.getByRole('listitem')).toHaveText(['trip']);
  await keyword.fill('par');
  await expect(panel.getByRole('option')).toHaveText(['paris']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(keywords.getByRole('listitem')).toHaveText(['trip', 'paris']);
  await keyword.fill('바다, 노을');
  await page.keyboard.press('Enter');
  await expect(keywords.getByRole('listitem')).toHaveText([
    'trip',
    'paris',
    '바다',
    '노을',
  ]);

  // Of two, what one of them has says so; pressed, both have it.
  await pick(page, 'IMG_0039.jpg', 'IMG_0038.jpg');
  const some = keywords.getByRole('button', { name: '바다, on 1 of 2' });
  await expect(some).toBeVisible();
  await some.click();
  await expect
    .poll(async () => (await infoOf(page, 'kept-00038'))?.keywords)
    .toEqual(['trip', '바다']);
  // Taken off both, and back as each had them.
  await keywords.getByRole('button', { name: 'Take 바다 off' }).click();
  await expect
    .poll(async () => (await infoOf(page, 'kept-00038'))?.keywords)
    .toEqual(['trip']);
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect
    .poll(async () => (await infoOf(page, 'kept-00039'))?.keywords)
    .toEqual(['trip', 'paris', '바다', '노을']);

  // Two photos of one day are taken together: what one has is offered to the other.
  await page.getByRole('button', { name: 'Deselect' }).click();
  await pick(page, 'IMG_0036.jpg', 'IMG_0035.jpg');
  await panel.getByRole('button', { name: 'Change…' }).click();
  const dialog = page.getByRole('dialog', { name: 'When it was taken' });
  await dialog.getByLabel('Taken').fill('2026-02-09T00:00');
  await dialog.getByRole('button', { name: /^Change/ }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Deselect' }).click();
  await press('IMG_0035.jpg').focus();
  const nearby = panel.getByRole('group', {
    name: 'On photos taken with these',
  });
  await nearby.getByRole('button', { name: '노을' }).click();
  await expect
    .poll(async () => (await infoOf(page, 'kept-00035'))?.keywords)
    .toContain('노을');
  await expect(nearby.getByRole('button', { name: '노을' })).toHaveCount(0);
});

test('when they were taken is set, moved by hours, and as the camera said', async ({
  page,
}) => {
  const { cells } = await withLibrary(page, 12);
  await page.keyboard.press('i');
  const { panel } = infoPanel(page);
  // Photo 3 was taken on January 4, photo 5 on the 6th.
  await pick(page, 'IMG_0005.jpg', 'IMG_0003.jpg');
  await expect(panel).toContainText('Jan 4, 2026');
  await expect(panel).toContainText('Jan 6, 2026');
  const change = async (way: string) => {
    await panel.getByRole('button', { name: 'Change…' }).click();
    await page.getByRole('radio', { name: way }).click();
  };
  const press = async () => {
    const dialog = page.getByRole('dialog', { name: 'When it was taken' });
    await dialog.getByRole('button', { name: /^Change/ }).click();
    await expect(dialog).toBeHidden();
  };
  const taken = async (id: string) => (await infoOf(page, id))?.taken;

  await change('Set the first, move the rest as much');
  await page.getByLabel('Taken', { exact: true }).fill('2027-01-04T09:30');
  await expect(page.getByRole('status')).toContainText('Jan 4, 2027');
  await press();
  await expect.poll(() => taken('kept-00003')).toBe('2027-01-04T09:30:00');
  await expect.poll(() => taken('kept-00005')).toBe('2027-01-06T09:30:00');

  await change('Move by hours');
  await page.getByRole('spinbutton', { name: 'Hours' }).fill('-9.5');
  await press();
  await expect.poll(() => taken('kept-00005')).toBe('2027-01-06T00:00:00');
  // The order goes by it.
  await page.getByRole('button', { name: 'Deselect' }).click();
  await page.getByRole('button', { name: /^Order:/ }).click();
  await page.getByRole('menuitem', { name: 'Date taken' }).click();
  await expect(cells.first()).toHaveAttribute('data-photo', 'kept-00005');

  await pick(page, 'IMG_0005.jpg', 'IMG_0003.jpg');
  await change('As the camera said');
  await press();
  await expect.poll(() => taken('kept-00005')).toBeUndefined();
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect.poll(() => taken('kept-00005')).toBe('2027-01-06T00:00:00');
});

test('what is said again and again is kept, and put on others at a press', async ({
  page,
}) => {
  const { press } = await withLibrary(page, 12);
  await page.keyboard.press('i');
  const { panel, field, keyword } = infoPanel(page);
  await press('IMG_0011.jpg').focus();
  await field('Made by').fill('Mina Kim');
  await page.keyboard.press('Enter');
  await keyword.fill('studio');
  await page.keyboard.press('Enter');
  await panel.getByRole('button', { name: 'Presets' }).click();
  await page.getByRole('menuitem', { name: 'Keep what is said here…' }).click();
  await page
    .locator('[data-slot="dialog-content"]')
    .getByLabel('Name')
    .fill('My studio');
  await page.keyboard.press('Enter');
  await expect(page.getByText('My studio is kept')).toBeVisible();

  await pick(page, 'IMG_0010.jpg', 'IMG_0009.jpg');
  await panel.getByRole('button', { name: 'Presets' }).click();
  await page.getByRole('menuitem', { name: 'My studio' }).click();
  for (const id of ['kept-00010', 'kept-00009']) {
    await expect
      .poll(() => infoOf(page, id))
      .toMatchObject({
        creator: 'Mina Kim',
        keywords: ['trip', 'studio'],
      });
  }
  await panel.getByRole('button', { name: 'Presets' }).click();
  // By keys: into the submenu, and its first.
  await page.getByRole('menuitem', { name: 'Delete a preset' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await panel.getByRole('button', { name: 'Presets' }).click();
  await expect(page.getByRole('menuitem', { name: 'My studio' })).toHaveCount(
    0,
  );
});

test.describe('looked at large', () => {
  // The photos' files are found again by their handles, which a private window
  // of the browser the tests run in on GitHub can't read back: it goes down.
  test.use({ diskProfile: true });

  test('the same is said of the photo looked at', async ({ page }) => {
    await page.goto('/');
    await importDrawn(
      page,
      [0, 1].map((i) => ({ name: `IMG_${i}.png`, width: 900, height: 600 })),
    );
    await libraryOf(page).press('IMG_0').focus();
    await page.keyboard.press('Space');
    const { root } = lookOf(page);
    await expect(root).toBeVisible();
    await page.keyboard.press('i');
    const { panel, field, keyword } = infoPanel(page);
    await field('Title').click();
    await page.keyboard.type('Pip x 3');
    // Its keys are the field's while it is typed in.
    await expect(root).toBeVisible();
    await keyword.click();
    await page.keyboard.type('sea');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await root.focus();
    await page.keyboard.press('ArrowRight');
    await expect(panel.getByRole('heading')).toHaveText('IMG_1.png');
    await expect(field('Title')).toHaveValue('');
    await page.keyboard.press('ArrowLeft');
    await expect(field('Title')).toHaveValue('Pip x 3');
    // The faces take its place, not half of it.
    await page.keyboard.press('Shift+F');
    await expect(panel).toBeHidden();
  });
});
