import { keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { keepModels } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  stubFaceModel,
  test,
} from '../fixtures';
import { standInRecognition } from '../retouch/faces';
import { importDrawn, libraryOf } from './library';

/*
 * Who is in Home's photos (docs/build/items/S-42.md): faces found, those
 * alike together, and named. Every photo has one face in its middle, and
 * photos of one colour are one person (`standInRecognition`).
 */

// The photos' files are found again by their handles, which a private window
// of the browser the tests run in on GitHub can't read back: it goes down.
test.use({ diskProfile: true });

/** Home with a photo of each colour, at the faces. */
async function atFaces(
  page: Page,
  colors: readonly string[],
  { found = true, pause = 0 } = {},
) {
  await stubFaceModel(page, [{ x: 0.5, y: 0.45, size: 0.5 }]);
  await standInRecognition(page, pause);
  await keepModels(page, keptItem('identity'));
  await page.goto('/');
  await importDrawn(
    page,
    colors.map((color, i) => ({
      name: `IMG_${i}.png`,
      width: 900,
      height: 600,
      color,
    })),
  );
  await page.getByRole('button', { name: 'Collections and keywords' }).click();
  await page.getByRole('button', { name: 'Name the faces' }).click();
  if (!found) return;
  await page.getByRole('button', { name: 'Look for faces' }).click();
  await expect(page.getByText('Every photo is looked through.')).toBeVisible({
    timeout: 20_000,
  });
}

/** The faces with no name yet, those alike in one. */
const groupsOf = (page: Page) =>
  page.getByRole('region', { name: 'Who are they?' }).getByRole('listitem');
const peopleOf = (page: Page) =>
  page
    .getByRole('region', { name: 'People', exact: true })
    .getByRole('listitem');

const RED = '#ff0000';
const BLUE = '#0000ff';
const LIME = '#00ff00';

test('faces alike are together, named once, suggested after, and left out', async ({
  page,
}) => {
  await atFaces(page, [RED, BLUE, RED, LIME, BLUE, RED]);
  const groups = groupsOf(page);
  const people = peopleOf(page);
  await expect(groups).toHaveCount(3);
  await expect(groups.nth(0)).toContainText('3 faces');
  await expect(groups.nth(1)).toContainText('2 faces');
  // The face itself, as it is in its photo.
  await expect
    .poll(() =>
      groups
        .nth(0)
        .locator('canvas')
        .evaluate((canvas: HTMLCanvasElement) => [
          ...(canvas.getContext('2d')?.getImageData(20, 20, 1, 1).data ?? []),
        ]),
    )
    .toEqual([255, 0, 0, 255]);

  // One of the three is someone else, says the person.
  await groups.nth(0).getByRole('button', { name: /faces/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Who are they?' });
  await expect(dialog.getByRole('status')).toHaveText('3 of 3 selected');
  await dialog.getByRole('button', { name: 'Face 3' }).click();
  const who = dialog.getByRole('combobox', { name: 'Who is it?' });
  await who.fill('민아');
  await who.press('Enter');
  await expect(people).toHaveCount(1);
  await expect(people.nth(0)).toContainText('2 photos');
  // The one left out looks like her: a press says it is.
  const maybe = page.getByRole('button', { name: 'It is 민아' });
  await maybe.click();
  await expect(people.nth(0)).toContainText('3 photos');
  await expect(maybe).toHaveCount(0);

  // The blue ones by another name, then by the same: one person.
  const first = groups.first().getByRole('combobox', { name: 'Who is it?' });
  await first.fill('Mina');
  await first.press('Enter');
  await expect(people).toHaveCount(2);
  await people
    .nth(1)
    .getByRole('button', { name: /What to do/ })
    .click();
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  const rename = page.locator('[data-slot="dialog-content"]');
  await rename.getByLabel('Name', { exact: true }).fill('민아');
  await expect(rename).toContainText('they become one person');
  await rename.getByRole('button', { name: 'Make them one' }).click();
  await expect(people).toHaveCount(1);
  await expect(people.nth(0)).toContainText('5 photos');

  // No one: gone, and back with Undo.
  await expect(groups).toHaveCount(1);
  await groups
    .first()
    .getByRole('button', { name: /What to do/ })
    .click();
  await page.getByRole('menuitem', { name: /Leave out/ }).click();
  await expect(groups).toHaveCount(0);
  await page
    .getByRole('dialog')
    .filter({ hasText: '1 face is left out' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(groups).toHaveCount(1);

  // Her photos, from her face; and again the next time.
  await people
    .nth(0)
    .getByRole('button', { name: /민아.*5 photos/ })
    .click();
  await expect(libraryOf(page).cells).toHaveCount(5);
  await expect(page.getByRole('heading', { name: '민아 5' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /^민아 5$/ }).click();
  await expect(libraryOf(page).cells).toHaveCount(5);
});

test('a face taken for someone is put right, and a name forgotten', async ({
  page,
}) => {
  await atFaces(page, [RED, RED, RED]);
  const people = peopleOf(page);
  const first = groupsOf(page)
    .first()
    .getByRole('combobox', { name: 'Who is it?' });
  await first.fill(LONG_NAME);
  await first.press('Enter');
  await expect(people.nth(0)).toContainText('3 photos');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the people');
  const ask = async (item: string) => {
    await people
      .nth(0)
      .getByRole('button', { name: /What to do/ })
      .click();
    await page.getByRole('menuitem', { name: item }).click();
  };
  await ask('Look at the faces…');
  const dialog = page.locator('[data-slot="dialog-content"]');
  await dialog.getByRole('button', { name: 'Face 1' }).click();
  await expectNoCutText(page, 'the faces of someone');
  await dialog.getByRole('button', { name: 'I don’t know who' }).click();
  await expect(people.nth(0)).toContainText('2 photos');
  await expect(groupsOf(page)).toHaveCount(1);
  await ask('Forget the name');
  await expect(people).toHaveCount(0);
  await expect(groupsOf(page).first()).toContainText('3 faces');
});

test('looking for faces is stopped, and goes on from there', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const colors = Array.from({ length: 24 }, (_, i) => [RED, BLUE][i % 2]);
  await atFaces(page, colors, { found: false, pause: 150 });
  await expect(
    page.getByText('24 photos aren’t looked through yet.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Look for faces' }).click();
  await expect(
    page.getByText(/Looking for faces: [1-9]\d* of 24/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  const left = page.getByText(/\d+ photos? (aren’t|isn’t) looked through yet/);
  await expect(left).toBeVisible();
  const count = Number.parseInt(await left.innerText(), 10);
  expect(count).toBeLessThan(24);
  await expect(groupsOf(page).first()).toBeVisible();
  await page.getByRole('button', { name: 'Look for faces' }).click();
  await expect(
    page.getByText(new RegExp(`Looking for faces: \\d+ of ${count}`)),
  ).toBeVisible();
  await expect(page.getByText('Every photo is looked through.')).toBeVisible({
    timeout: 30_000,
  });
  await expect(groupsOf(page)).toHaveCount(2);
  await expect(groupsOf(page).first()).toContainText('12 faces');
});
