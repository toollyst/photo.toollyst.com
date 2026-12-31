import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  test,
} from '../fixtures';
import { infoOf, libraryOf, withLibrary } from './library';

/*
 * What Home's photos are in (docs/build/items/S-42.md): the collections and
 * the keywords beside them, and stacks made by when they were taken.
 */

const sideOf = (page: Page) => {
  const side = page.getByRole('navigation', { name: 'What the photos are in' });
  const row = (name: string) =>
    side.getByRole('listitem').filter({
      has: page.getByRole('button', { name: new RegExp(`^${name} ?\\d*$`) }),
    });
  return {
    side,
    row,
    go: (name: string) => row(name).locator('[data-go]').click(),
    /** What a row's ⋯ has. */
    ask: async (name: string, item: string) => {
      await row(name).hover();
      await row(name)
        .getByRole('button', { name: `What to do with ${name}` })
        .click();
      await page.getByRole('menuitem', { name: item }).click();
    },
  };
};

/** The collections as the device has them. */
const keptCollections = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('library');
    const file = await folder.getFileHandle('collections.json');
    return (await file.getFile()).text();
  });

const name = async (page: Page, text: string, press: string) => {
  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByLabel('Name', { exact: true }).fill(text);
  await dialog.getByRole('button', { name: press, exact: true }).click();
  await expect(dialog).toBeHidden();
};

const undo = (page: Page) =>
  page.getByRole('button', { name: 'Undo', exact: true }).first().click();

test('photos go in a collection and out of it, and one deleted comes back', async ({
  page,
}) => {
  const { cells, press } = await withLibrary(page, 40);
  await page.keyboard.press('b');
  const { side, row, go, ask } = sideOf(page);
  await expect(
    row('All photos').getByText('40', { exact: true }),
  ).toBeVisible();
  await press('IMG_0039.jpg').click({ modifiers: ['ControlOrMeta'] });
  await press('IMG_0037.jpg').click({ modifiers: ['ControlOrMeta'] });
  await side.getByRole('button', { name: 'New collection' }).click();
  await expect(page.getByText('The 2 photos selected go in it.')).toBeVisible();
  await name(page, 'Wedding', 'Create');
  await expect(row('Wedding').getByText('2', { exact: true })).toBeVisible();
  // Another from its menu.
  await page.keyboard.press('Escape');
  await press('IMG_0036.jpg').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add to a collection' }).hover();
  await page.getByRole('menuitem', { name: 'Wedding' }).click();
  await go('Wedding');
  await expect(cells).toHaveCount(3);
  await expect(page.getByRole('heading', { name: 'Wedding 3' })).toBeVisible();

  // In it, ⌫ takes one out of it: Recent has it still.
  await page.getByRole('button', { name: /^IMG_0036\.jpg/ }).focus();
  await page.keyboard.press('Backspace');
  await expect(cells).toHaveCount(2);
  await undo(page);
  await expect(cells).toHaveCount(3);
  await page.getByRole('button', { name: /^IMG_0036\.jpg/ }).focus();
  await page.keyboard.press('Backspace');
  await expect(cells).toHaveCount(2);

  await ask('Wedding', 'Rename…');
  await name(page, 'Mina and Jun', 'Rename');
  await expect(
    page.getByRole('heading', { name: 'Mina and Jun 2' }),
  ).toBeVisible();
  await ask('Mina and Jun', 'Delete the collection');
  await expect(page.getByRole('heading', { name: 'Recent 40' })).toBeVisible();
  await expect(row('Mina and Jun')).toHaveCount(0);
  await undo(page);
  await expect(row('Mina and Jun')).toBeVisible();
  // As it is the next time too, once it is written, the side as it was left.
  await expect.poll(() => keptCollections(page)).toContain('Mina and Jun');
  await page.reload();
  await expect(
    sideOf(page).row('Mina and Jun').getByText('2', { exact: true }),
  ).toBeVisible();
});

test('a filter kept as a collection goes on by itself, and can be changed', async ({
  page,
}) => {
  const { cells, press } = await withLibrary(page, 60);
  await page.keyboard.press('b');
  const { row, go, ask } = sideOf(page);
  await page.getByRole('button', { name: 'Filter' }).click();
  const panel = page.getByRole('dialog', { name: 'Filter' });
  await expect(
    panel.getByRole('button', { name: 'Keep as a collection…' }),
  ).toBeDisabled();
  await panel.getByRole('button', { name: '5 stars' }).click();
  await panel.getByRole('button', { name: 'Keep as a collection…' }).click();
  await name(page, 'The best', 'Create');
  await expect(cells).toHaveCount(10);
  await expect(
    page.getByRole('heading', { name: 'The best 10' }),
  ).toBeVisible();
  // One that comes to be like that is in it.
  await go('All photos');
  await press('IMG_0058.jpg').focus();
  await page.keyboard.press('5');
  await expect(row('The best').getByText('11', { exact: true })).toBeVisible();

  await ask('The best', 'Change its filter');
  await expect(cells).toHaveCount(11);
  await page.getByRole('button', { name: /^Filter/ }).click();
  await panel.getByRole('button', { name: 'Picks', exact: true }).click();
  await panel.getByRole('button', { name: 'Keep the change' }).click();
  await expect(row('The best').getByText('5', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The best 5' })).toBeVisible();

  // Of a keyword's photos, the keyword is one of its rules.
  await page.keyboard.press('Escape');
  await go('paris');
  await expect(cells).toHaveCount(9);
  await page.getByRole('button', { name: /^Filter/ }).click();
  await panel.getByRole('button', { name: 'Rejects' }).click();
  const found = await cells.count();
  await panel.getByRole('button', { name: 'Keep as a collection…' }).click();
  await name(page, 'Not Paris', 'Create');
  await expect(cells).toHaveCount(found);
});

test('the keywords are a tree, and another name goes on the photos', async ({
  page,
}) => {
  const { cells } = await withLibrary(page, 40);
  await page.keyboard.press('b');
  const { side, row, go, ask } = sideOf(page);
  await side.getByRole('button', { name: 'New keyword' }).click();
  await name(page, 'France', 'Create');
  await ask('paris', 'Change…');
  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByLabel('Under').selectOption('France');
  await dialog.getByLabel('Also called').fill('파리, City of Light');
  await dialog
    .getByRole('switch', { name: 'Written in exported files' })
    .click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  // Closed, it has what is under it: six photos of paris.
  await expect(row('France').getByText('6', { exact: true })).toBeVisible();
  await expect(row('paris')).toHaveCount(0);
  await go('France');
  await expect(cells).toHaveCount(6);
  await side.getByRole('button', { name: 'Open France' }).click();
  await expect(row('paris')).toBeVisible();

  // Renamed, the photos have the new word.
  await ask('paris', 'Change…');
  await expect(dialog.getByLabel('Also called')).toHaveValue(
    '파리, City of Light',
  );
  await name(page, 'Paris 2026', 'Save');
  await go('Paris 2026');
  await expect(cells).toHaveCount(6);
  await expect
    .poll(async () => (await infoOf(page, 'kept-00000'))?.keywords)
    .toEqual(['trip', 'Paris 2026']);
  // A name another has is refused, and says so.
  await ask('Paris 2026', 'Change…');
  await dialog.getByLabel('Name', { exact: true }).fill('france');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await page.keyboard.press('Escape');
  await ask('Paris 2026', 'Take out of the list');
  // Out of the list, at the top again, on its photos all the same.
  await expect(row('France').getByText('0', { exact: true })).toBeVisible();
  await expect(row('Paris 2026').getByText('6', { exact: true })).toBeVisible();
});

test('photos taken close together are stacked, once it says how many', async ({
  page,
}) => {
  // Photo 300 was taken the day photo 0 was, and so on.
  const { list } = await withLibrary(page, 312);
  await expect(page.getByRole('heading', { name: 'Recent 312' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Stack by time…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Stack by time' });
  await expect(dialog.getByRole('status')).toHaveText(
    'Makes 12 stacks of 24 photos.',
  );
  await dialog.getByRole('button', { name: 'Stack', exact: true }).click();
  await expect(page.getByText('12 stacks made')).toBeVisible();
  await expect(
    list.getByRole('button', { name: 'Open the stack of 2' }).first(),
  ).toBeVisible();
  await undo(page);
  await expect(
    list.getByRole('button', { name: 'Open the stack of 2' }),
  ).toHaveCount(0);
});

test('beside the photos nothing is cut or spills, whatever its name', async ({
  page,
}) => {
  await withLibrary(page, 60);
  await page.keyboard.press('b');
  const { side } = sideOf(page);
  await side.getByRole('button', { name: 'New collection' }).click();
  await name(page, LONG_NAME, 'Create');
  await side.getByRole('button', { name: 'New keyword' }).click();
  await name(
    page,
    '아주 긴 이름을 가진 키워드 하나가 여기에 있습니다',
    'Create',
  );
  await page.keyboard.press('i');
  await side.getByRole('button', { name: /^All photos/ }).click();
  await page.keyboard.press('ArrowRight');
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(100);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, `both sides at ${width}, ${scheme}`);
    }
  }
  // Narrower there is room for one of them.
  await page.setViewportSize({ width: 800, height: 800 });
  await page.getByRole('button', { name: 'Information' }).click();
  await page.getByRole('button', { name: 'Information' }).click();
  await expect(side).toBeHidden();
  await expectNoHorizontalOverflow(page);
  await page.getByRole('searchbox', { name: 'Find photos' }).fill('img');
  await page.setViewportSize({ width: 700, height: 800 });
  await page.waitForTimeout(100);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'found, narrow');
  await page.goto('/ko');
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(libraryOf(page).cells.first()).toBeAttached();
  await page.keyboard.press('b');
  await expect(
    page.getByRole('navigation', { name: '사진이 들어 있는 곳' }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'both sides in Korean');
});
