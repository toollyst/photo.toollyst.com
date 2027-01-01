import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  test,
} from '../fixtures';
import { libraryOf, withLibrary } from './library';

/*
 * Collections in sets and in an order of their own, the painter, and
 * keywords at hand and from a file (docs/build/items/N-26.md).
 */

const sideOf = (page: Page) =>
  page.getByRole('navigation', { name: 'What the photos are in' });

const infoOf = (page: Page) =>
  page.getByRole('complementary', { name: 'Information' });

const rowOf = (page: Page, name: string) =>
  sideOf(page)
    .getByRole('listitem')
    .filter({
      has: page.getByRole('button', { name: new RegExp(`^${name} ?\\d*$`) }),
    });

const go = (page: Page, name: string) =>
  rowOf(page, name).locator('[data-go]').click();

const ask = async (page: Page, name: string, item: string) => {
  await rowOf(page, name).hover();
  await rowOf(page, name)
    .getByRole('button', { name: `What to do with ${name}` })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
};

const nameIt = async (page: Page, text: string) => {
  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByLabel('Name', { exact: true }).fill(text);
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(dialog).toBeHidden();
};

const pick = async (page: Page, names: string[]) => {
  for (const name of names) {
    await libraryOf(page)
      .press(name)
      .click({ modifiers: ['ControlOrMeta'] });
  }
};

/** A collection of some of Home's photos, gone to. */
async function collected(page: Page, name: string, names: string[]) {
  await pick(page, names);
  await sideOf(page)
    .getByRole('button', { name: 'New collection', exact: true })
    .click();
  await nameIt(page, name);
}

/** The names of the photos that show, in their order. */
const shown = async (page: Page) =>
  (
    await libraryOf(page)
      .cells.locator('[data-photo-press]')
      .evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')))
  ).map((label) => label?.match(/^IMG_0*(\d+)/)?.[1]);

test('a set holds collections: it has all their photos, and they stay when it goes', async ({
  page,
}) => {
  await withLibrary(page, 12);
  await page.keyboard.press('b');
  await collected(page, 'Rome', ['IMG_0003', 'IMG_0004']);
  await page.keyboard.press('Escape');
  await collected(page, 'Paris', ['IMG_0004', 'IMG_0005']);
  await page.keyboard.press('Escape');
  await sideOf(page)
    .getByRole('button', { name: 'New set of collections' })
    .click();
  await nameIt(page, 'Trips');
  // One is dragged in, the other goes by its menu.
  await rowOf(page, 'Rome')
    .locator('[data-go]')
    .dragTo(rowOf(page, 'Trips').locator('[data-go]'));
  await expect(
    rowOf(page, 'Trips').getByText('2', { exact: true }),
  ).toBeVisible();
  await rowOf(page, 'Paris').hover();
  await rowOf(page, 'Paris')
    .getByRole('button', { name: 'What to do with Paris' })
    .click();
  await page.getByRole('menuitem', { name: 'Put in a set' }).hover();
  await page.getByRole('menuitem', { name: 'Trips' }).click();
  await expect(
    rowOf(page, 'Trips').getByText('3', { exact: true }),
  ).toBeVisible();
  await go(page, 'Trips');
  await expect(libraryOf(page).cells).toHaveCount(3);
  await sideOf(page).getByRole('button', { name: 'Close Trips' }).click();
  await expect(rowOf(page, 'Rome')).toHaveCount(0);
  await sideOf(page).getByRole('button', { name: 'Open Trips' }).click();
  await ask(page, 'Trips', 'Delete the set');
  await expect(rowOf(page, 'Trips')).toHaveCount(0);
  await expect(rowOf(page, 'Rome')).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(
    rowOf(page, 'Trips').getByText('3', { exact: true }),
  ).toBeVisible();
});

test('photos are dragged into an order of their own, which their files go by', async ({
  page,
}) => {
  await withLibrary(page, 12);
  await page.keyboard.press('b');
  await collected(page, 'Book', ['IMG_0003', 'IMG_0004', 'IMG_0005']);
  await go(page, 'Book');
  const { cells } = libraryOf(page);
  const press = (name: string) =>
    page
      .getByRole('list', { name: 'Book' })
      .getByRole('button', { name: new RegExp(`^${name}`) });
  await expect(cells).toHaveCount(3);
  const before = await shown(page);
  const [first, second, last] = before.map((each) => `IMG_000${each}`);
  const box = await press(last).boundingBox();
  if (!box) throw new Error('no photo');
  await press(first).dragTo(press(last), {
    targetPosition: { x: box.width - 6, y: box.height / 2 },
  });
  const moved = [before[1], before[2], before[0]];
  await expect.poll(() => shown(page)).toEqual(moved);
  await expect(
    page.getByRole('button', { name: 'Order: Own order' }),
  ).toBeVisible();
  // By the menu too, for a finger and the keys.
  await press(second).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Place in the collection' }).hover();
  await page.getByRole('menuitem', { name: 'Last' }).click();
  const own = [before[2], before[0], before[1]];
  await expect.poll(() => shown(page)).toEqual(own);
  // Another order, and back: it is kept.
  await page.getByRole('button', { name: 'Order: Own order' }).click();
  await page.getByRole('menuitem', { name: 'Name' }).click();
  await expect.poll(() => shown(page)).toEqual(['3', '4', '5']);
  await page.reload();
  await go(page, 'Book');
  await page.getByRole('button', { name: /^Order/ }).click();
  await page.getByRole('menuitem', { name: 'Own order' }).click();
  await expect.poll(() => shown(page)).toEqual(own);
  // What is done with them goes by it: their numbers, as an export's and a book's pages.
  await cells.first().locator('[data-photo-press]').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  const names = page.getByRole('dialog', { name: 'Rename 3 photos' });
  await names.getByRole('textbox', { name: 'New name' }).fill('{n}');
  await expect(names.getByRole('listitem')).toHaveText(
    own.map((each, n) => new RegExp(`^IMG_000${each}.*${n + 1}\\.\\w+$`)),
  );
});

test('photos dragged onto a collection are in it', async ({ page }) => {
  await withLibrary(page, 12);
  await page.keyboard.press('b');
  await collected(page, 'Best', ['IMG_0003']);
  await page.keyboard.press('Escape');
  await pick(page, ['IMG_0006', 'IMG_0007']);
  await libraryOf(page)
    .press('IMG_0006')
    .dragTo(rowOf(page, 'Best').locator('[data-go]'));
  await expect(
    rowOf(page, 'Best').getByText('3', { exact: true }),
  ).toBeVisible();
});

test('the painter puts keywords and stars on photos it goes over, and with ⌥ takes them off', async ({
  page,
}) => {
  await withLibrary(page, 12);
  const { press } = libraryOf(page);
  await page.keyboard.press('ControlOrMeta+Alt+k');
  await page.getByLabel('What it puts on').fill('sea, boat');
  const centre = async (name: string) => {
    const box = await press(name).boundingBox();
    if (!box) throw new Error('no photo');
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const stroke = async (names: string[]) => {
    await page.mouse.move(...(await centre(names[0])));
    await page.mouse.down();
    for (const name of names.slice(1)) {
      await page.mouse.move(...(await centre(name)), { steps: 8 });
    }
    await page.mouse.up();
  };
  await stroke(['IMG_0011', 'IMG_0010', 'IMG_0009']);
  await expect(page.getByText('Changed on 3 photos')).toBeVisible();
  await page.keyboard.down('Alt');
  await stroke(['IMG_0010']);
  await page.keyboard.up('Alt');
  await page.getByLabel('What to paint').selectOption('Stars');
  await page.getByLabel('What it puts on').selectOption('4 stars');
  await stroke(['IMG_0011']);
  await expect(press('IMG_0011').locator('[data-marks]')).toHaveText('4');
  await page.getByRole('button', { name: 'Put the painter away' }).click();
  await page.keyboard.press('i');
  const keywords = infoOf(page).getByRole('list', { name: 'Keywords' });
  await press('IMG_0011').focus();
  await expect(keywords.getByRole('listitem')).toHaveText([
    'trip',
    'sea',
    'boat',
  ]);
  await press('IMG_0010').focus();
  await expect(keywords.getByRole('listitem')).toHaveText(['trip']);
});

test('keywords are kept as a set, each on a key, and come in from Lightroom’s file', async ({
  page,
}) => {
  await withLibrary(page, 12);
  const { press } = libraryOf(page);
  await page.keyboard.press('b');
  await page.keyboard.press('i');
  await press('IMG_0011').focus();
  const info = infoOf(page);
  await info
    .getByLabel('Keywords', { exact: true })
    .first()
    .fill('bride, rings');
  await page.keyboard.press('Enter');
  const hand = info.locator('[data-hand-words]');
  await hand
    .getByRole('button', { name: 'Keep these photos’ keywords as a set' })
    .click();
  await hand.getByLabel('Name of the set').fill('Wedding');
  await page.keyboard.press('Enter');
  await expect(hand.getByLabel('Keyword set')).toHaveValue('Wedding');
  await press('IMG_0010').focus();
  const words = info.getByRole('list', { name: 'Keywords' });
  await page.keyboard.press('Alt+3');
  await expect(words.getByRole('listitem')).toHaveText(['trip', 'rings']);
  await page.keyboard.press('Alt+3');
  await expect(words.getByRole('listitem')).toHaveText(['trip']);

  const chooser = page.waitForEvent('filechooser');
  await sideOf(page)
    .getByRole('button', { name: 'What to do with Keywords' })
    .click();
  await page
    .getByRole('menuitem', { name: 'Bring in a keyword file…' })
    .click();
  await (await chooser).setFiles({
    name: 'list.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Animals\n\tBirds\n\t\t{Aves}\n\t\tHeron\n'),
  });
  await expect(page.getByText('3 keywords added to the list')).toBeVisible();
  const saved = page.waitForEvent('download');
  await sideOf(page)
    .getByRole('button', { name: 'What to do with Keywords' })
    .click();
  await page
    .getByRole('menuitem', { name: 'Save the list as a file…' })
    .click();
  const file = await (await saved).createReadStream();
  const text = (await file.toArray()).join('');
  expect(text).toContain('Animals\n\tBirds\n\t\t{Aves}\n\t\tHeron\n');
});

for (const path of ['/', '/ko']) {
  test(`nothing is cut or pokes out: ${path}`, async ({ page }) => {
    await withLibrary(page, 12);
    await page.keyboard.press('b');
    await page.keyboard.press('i');
    await collected(page, LONG_NAME, ['IMG_0003']);
    await page.keyboard.press('Escape');
    await sideOf(page)
      .getByRole('button', { name: 'New set of collections' })
      .click();
    await nameIt(page, LONG_NAME);
    await page.goto(path);
    await page.setViewportSize({ width: 1024, height: 760 });
    await expect(libraryOf(page).cells.first()).toBeVisible();
    await page.keyboard.press('ControlOrMeta+Alt+k');
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
  });
}
