import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { expect, settle, test, ui } from '../fixtures';
import {
  addPart,
  maskInHand,
  partNames,
  parts,
  rested,
  takeMask,
} from '../masks/mask';
import { thingsPhoto } from '../things';
import { areaStage, title } from './area-draw';
import { keepPicture, pixelsOf } from './area-work';
import { expectTitle, modelsCard, openThings } from './find';
import {
  ask,
  badge,
  chip,
  openNamed,
  thingChips,
  wordsField,
} from './find-named';
import { edgeOf, edgeThere, maskOf } from './selection';

/** The box of what is selected in the photo's pixels (600 × 400), to 20 of them; null for nothing. */
const boxOf = async (page: Page) =>
  (await maskOf(page))?.box?.map((value) => Math.round(value / 20) * 20) ??
  null;

const noEdge = (page: Page) =>
  expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'none');

test('a name selects all that is called so, one undo; another word is quick, for the photo is looked at once', async ({
  page,
}) => {
  const { runs } = await openNamed(page);
  await page.keyboard.press('m');
  await ask(page, 'blue ball');
  await expectTitle(page, 'blue ball');
  await edgeThere(page);
  await expect.poll(() => boxOf(page)).toEqual([380, 220, 120, 120]);
  // One of it: nothing to choose among.
  await expect(thingChips(page)).toHaveCount(0);
  await ask(page, 'red thing');
  await expectTitle(page, 'red thing');
  await expect(chip(page, 3)).toBeVisible();
  expect(runs.look).toBe(1);
  expect(runs.words).toBe(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expectTitle(page, 'blue ball');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(title(page)).not.toContainText('Selection');
  await noEdge(page);
});

test('of several, one is left out or put back by its number in the column or on the photo; none left selects nothing', async ({
  page,
}) => {
  const { runs } = await openNamed(page);
  await page.keyboard.press('m');
  await ask(page, 'red');
  await expectTitle(page, 'red');
  await edgeThere(page);
  const both = await boxOf(page);
  expect(both).toEqual([60, 60, 480, 300]);
  const asked = { ...runs };
  await expect(chip(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 1).click();
  await expect(chip(page, 1)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => boxOf(page)).toEqual([440, 60, 100, 80]);
  await badge(page, 1).click();
  await expect.poll(() => boxOf(page)).toEqual(both);
  await badge(page, 2).click();
  await expect(chip(page, 2)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => boxOf(page)).toEqual([60, 60, 180, 300]);
  // The thing on the photo is not what a press there took.
  await expectTitle(page, 'red');
  // Their edges were found already: no model runs again.
  expect({ ...runs }).toEqual(asked);
  await badge(page, 1).click();
  await noEdge(page);
  await expect(thingChips(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(chip(page, 1)).toHaveAttribute('aria-pressed', 'true');
});

test('asked for in a color, those of another are left out, to be put back', async ({
  page,
}) => {
  await openNamed(page);
  await page.keyboard.press('m');
  // The person, their shirt, the ball and the box.
  await ask(page, 'red thing');
  await expect(chip(page, 4)).toBeVisible();
  await edgeThere(page);
  expect(
    await thingChips(page)
      .getByRole('button')
      .evaluateAll((all) => all.map((each) => each.ariaPressed)),
  ).toEqual(['true', 'false', 'false', 'true']);
  expect(await boxOf(page)).toEqual([60, 60, 480, 300]);
  await ask(page, 'blue thing');
  await expect.poll(() => boxOf(page)).toEqual([380, 220, 120, 120]);
  // None is: they are told by their name alone.
  await ask(page, 'purple thing');
  await expectTitle(page, 'purple thing');
  await expect(thingChips(page).locator('[aria-pressed="false"]')).toHaveCount(
    0,
  );
});

test('what isn’t there is said, and the selection stays as it was; no words ask for nothing', async ({
  page,
}) => {
  const { runs } = await openNamed(page);
  await page.keyboard.press('m');
  await ask(page, 'blue');
  await expectTitle(page, 'blue');
  await edgeThere(page);
  const before = (await maskOf(page))?.digest;
  await ask(page, 'unicorn');
  await expect(page.getByText('Nothing called that was found')).toBeVisible();
  await expectTitle(page, 'blue');
  expect((await maskOf(page))?.digest).toBe(before);
  const asked = { ...runs };
  await ask(page, '   ');
  await settle(page);
  expect({ ...runs }).toEqual(asked);
  // As many letters as anyone would type.
  await wordsField(page).fill('a very long name '.repeat(40));
  await wordsField(page).press('Enter');
  await expect(ui(page).column).toBeVisible();
  expect((await wordsField(page).inputValue()).length).toBeLessThanOrEqual(200);
});

test('words are added to and taken from what is selected, as every tool does', async ({
  page,
}) => {
  await openNamed(page);
  await page.keyboard.press('m');
  await ask(page, 'blue');
  await edgeThere(page);
  await ui(page)
    .column.getByRole('button', { name: 'Add to the selection' })
    .click();
  await ask(page, 'red');
  await expect(chip(page, 2)).toBeVisible();
  await expect.poll(() => boxOf(page)).toEqual([60, 60, 480, 300]);
  await expect(badge(page, 1)).toBeVisible();
  // All of them left out, the ball stays.
  await chip(page, 1).click();
  await chip(page, 2).click();
  await expect.poll(() => boxOf(page)).toEqual([380, 220, 120, 120]);
});

test('without its models it says how large they are, and Escape or closing it leaves all as it was', async ({
  page,
}) => {
  await openThings(page, { items: [], faces: [] });
  await page.keyboard.press('m');
  await ask(page, 'red');
  const card = modelsCard(page);
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Models find things by their name');
  await expect(card).toContainText('315.8 MB');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await noEdge(page);
});

test('stopped while it looks, nothing is selected', async ({ page }) => {
  await openNamed(page, { hold: { look: 2500 } });
  await page.keyboard.press('m');
  await ask(page, 'red');
  const pill = page.locator('[data-finding]');
  await expect(pill).toContainText('Finding it by its name…');
  await pill.getByRole('button', { name: 'Stop' }).click();
  await expect(pill).toHaveCount(0);
  await settle(page);
  await noEdge(page);
});

test('⌘K: what no command is called is looked for in the photo, by the keyboard alone', async ({
  page,
}) => {
  await openNamed(page);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('red zebra');
  const row = page.locator('[data-command="find-in-photo"]');
  await expect(row).toHaveText(/Find it in the photo and select it/);
  await page.keyboard.press('Enter');
  await expect(areaStage(page)).toBeVisible();
  await expectTitle(page, 'red zebra');
  await expect(wordsField(page)).toHaveValue('red zebra');
  // And by its own name, to type them there.
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('find by name');
  await page.keyboard.press('Enter');
  await expect(wordsField(page)).toBeFocused();
});

test('a crop takes what was found along; what was left out stays out, to be put back', async ({
  page,
}) => {
  const { runs } = await openNamed(page);
  await page.keyboard.press('m');
  await ask(page, 'red');
  await chip(page, 2).click();
  await expect.poll(() => boxOf(page)).toEqual([60, 60, 180, 300]);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: { area: { x: 0.1, y: 0, width: 0.9, height: 1 } },
    layerId: null,
  });
  await expect.poll(() => boxOf(page)).toEqual([0, 60, 180, 300]);
  await expect(chip(page, 2)).toHaveAttribute('aria-pressed', 'false');
  await badge(page, 2).click();
  await expect.poll(() => boxOf(page)).toEqual([0, 60, 480, 300]);
  // The photo was looked at once, before the crop.
  expect(runs.look).toBe(1);
});

test('a name makes a part of a layer’s mask, its things left out there by number', async ({
  page,
}) => {
  await openNamed(page);
  await addLayer(page, 'layer:adjust', { exposure: -60 });
  await rested(page);
  await takeMask(page);
  await addPart(page, 'select-object');
  await ask(page, 'red');
  await expect(maskInHand(page)).toBeVisible();
  await expect(parts(page)).toHaveCount(1);
  await rested(page);
  expect(await partNames(page)).toEqual(['red']);
  await parts(page).first().locator('[aria-pressed]').first().click();
  await keepPicture(page, 'both');
  await page.locator('[data-found-values]').click();
  const things = page.getByRole('group', { name: 'Things found: red' });
  await things.getByRole('button', { name: 'Thing 2' }).click();
  await expect(things.getByRole('button', { name: 'Thing 2' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await rested(page);
  await keepPicture(page, 'one');
  const at: [number, number][] = [
    [80, 80],
    [490, 100],
  ];
  const [both, one] = [
    await pixelsOf(page, 'both', at),
    await pixelsOf(page, 'one', at),
  ];
  // The person is as dark as before, the box as it was.
  expect(one[0]).toEqual(both[0]);
  expect(one[1][0]).toBeGreaterThan(both[1][0] + 30);
});

test.describe('on a disk', () => {
  test.use({ diskProfile: true });

  test('opened again it is all there, and another word asks nothing of the photo', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const { runs } = await openNamed(page);
    await call(page, 'close_photo', { photoId: null });
    await openFromDisk(page, thingsPhoto('from-disk.png'));
    await settle(page);
    await page.keyboard.press('m');
    await ask(page, 'red');
    await chip(page, 1).click();
    await expect.poll(() => boxOf(page)).toEqual([440, 60, 100, 80]);
    const kept = (await maskOf(page))?.digest;
    const asked = { ...runs };
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => '__photoE2E' in window);
    await expect(ui(page).stage).toBeVisible();
    await expectTitle(page, 'red');
    await edgeThere(page);
    expect((await maskOf(page))?.digest).toBe(kept);
    // Put back, the thing left out is found as it was.
    await badge(page, 1).click();
    await expect.poll(() => boxOf(page)).toEqual([60, 60, 480, 300]);
    expect({ ...runs }).toEqual(asked);
    await page.keyboard.press('m');
    await ask(page, 'blue');
    await expectTitle(page, 'blue');
    expect(runs.look).toBe(asked.look);
  });
});
