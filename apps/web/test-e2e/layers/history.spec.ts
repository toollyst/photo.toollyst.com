import type { Page } from '@playwright/test';
import { dragSlider, fill, numberOf } from '../color/develop';
import { call } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
} from '../fixtures';
import { openGroup, put } from '../screens/column';
import { historyOf, openHistory, said, stepsOf, tabOf } from './history';

/*
 * What was done to the photo, beside its layers on top of the column
 * (docs/build/items/S-18.md): each edit said for what it changed, gone to
 * in one press, what is gone back from never lost; and snapshots, taken,
 * named, gone back to and taken away.
 */

const open = async (page: Page, path = '/') => {
  await page.goto(path);
  await openWithPicker(page, [await photo('beach.jpg')]);
  await settle(page);
};

test('says what each edit changed, and goes to one in one press', async ({
  page,
}) => {
  await open(page);
  await openHistory(page);
  await openGroup(page, 'Light');
  await dragSlider(page, 'Exposure', 0.675);
  const exposure = await numberOf(page, 'Exposure').inputValue();
  await fill(page, 'Highlights', -20);
  await fill(page, 'Highlights', -45);
  await put(page, 'layer:text', { text: 'Hello' });
  const { now, line, history } = historyOf(page);
  await expect(now).toHaveText('Add Text');
  expect(await said(page)).toEqual([
    'Add Text',
    'Highlights 0 → −45',
    `Exposure 0 → ${exposure}`,
    'As opened',
  ]);
  // The agent's is marked; the person's isn't.
  await expect(line('Add Text').getByRole('img')).toHaveCount(1);
  await expect(line('Exposure').getByRole('img')).toHaveCount(0);

  const stage = await ui(page).stage.boundingBox();
  await line('Exposure').getByRole('button').first().click();
  await expect(now).toHaveText(`Exposure 0 → ${exposure}`);
  // One step, and Undo and Redo go on from there.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(now).toHaveText('As opened');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(now).toHaveText('Highlights 0 → −45');
  await expect(line('Add Text')).toContainText('(undone)');
  expect(await ui(page).stage.boundingBox()).toEqual(stage);
  await expect(history).toBeVisible();
});

test('one menu is every line’s: by its button, a right click and the keys', async ({
  page,
}) => {
  await open(page);
  await openHistory(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 30);
  await fill(page, 'Contrast', 20);
  const { line, now } = historyOf(page);
  const items = page.getByRole('menuitem');
  const compared = ui(page).editor.locator('[data-compared="before"]');
  await line('Exposure').getByRole('button').first().click({ button: 'right' });
  // An edit can begin an action too.
  await expect(items).toHaveCount(3);
  await items.filter({ hasText: 'Compare with this' }).click();
  await expect(compared).toHaveText('Before: Exposure 0 → 30');
  // The focus goes back to the line as the menu goes, before it is taken elsewhere.
  await expect(line('Exposure').getByRole('button').first()).toBeFocused();
  // The photo is where it was: the menu goes nowhere.
  await expect(now).toHaveText('Contrast 0 → 20');

  const more = line('As opened').getByRole('button', {
    name: 'More about As opened',
  });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(items).toHaveCount(2);
  // Behind the menu nothing has a role any more.
  await expect(
    page.locator('[aria-label="More about As opened"]'),
  ).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(more).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(items).toHaveCount(2);
  // To the first with the arrow, wherever it begins.
  await page.keyboard.press('Home');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(items).toHaveCount(0);
  await expect(compared).toHaveText('Before: As opened');
});

test('keeps what is gone back from, and brings it back', async ({ page }) => {
  await open(page);
  await openHistory(page);
  for (const [name, value] of [
    ['Exposure', 10],
    ['Contrast', 20],
    ['Highlights', 30],
    ['Shadows', 40],
  ] as const) {
    await fill(page, name, value);
  }
  const { now, line, entries } = historyOf(page);
  await expect(now).toHaveText('Shadows 0 → 40');
  const all = await stepsOf(page);
  await line('Exposure').getByRole('button').first().click();
  await expect(now).toHaveText('Exposure 0 → 10');
  // Something else there, twice, with an undo between: neither takes the other's place.
  await fill(page, 'Whites', 15);
  await expect(now).toHaveText('Whites 0 → 15');
  await now.focus();
  await page.keyboard.press('ControlOrMeta+z');
  await fill(page, 'Blacks', -15);
  await expect(now).toHaveText('Blacks 0 → −15');
  expect(await said(page)).toEqual([
    'Blacks 0 → −15',
    'Exposure 0 → 10',
    'As opened',
  ]);
  const left = line('Exposure').getByRole('button', {
    name: '4 edits left here: bring them back',
  });
  await left.click();
  const items = page.getByRole('menuitem');
  await expect(items).toHaveText([
    'Whites 0 → 151 edit',
    'Shadows 0 → 403 edits',
  ]);
  await items.filter({ hasText: 'Shadows' }).click();
  await expect(now).toHaveText('Shadows 0 → 40');
  expect(await stepsOf(page)).toBe(all);
  // The two that were in its place are there now.
  await expect(
    entries.getByRole('button', { name: '2 edits left here' }),
  ).toBeVisible();
});

test('takes a snapshot, names it, goes back to it, and brings back one deleted', async ({
  page,
}) => {
  await open(page);
  await openHistory(page);
  await fill(page, 'Exposure', 30);
  const { take, chip, now } = historyOf(page);
  await take.click();
  const name = page.getByRole('textbox', { name: 'Name of the snapshot' });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Snapshot 1');
  await name.fill('Warm');
  await name.press('Enter');
  await expect(chip('Warm')).toContainText('As it is now');
  // Its small picture is made as it is taken.
  await expect(chip('Warm').locator('img')).toHaveAttribute(
    'src',
    /^data:image\/webp/,
  );
  await fill(page, 'Contrast', 50);
  await expect(chip('Warm')).not.toContainText('As it is now');
  // Another, its name left as it is.
  await take.click();
  await name.press('Escape');
  await expect(chip('Snapshot 2')).toContainText('As it is now');

  await chip('Warm').getByRole('button').first().click();
  await expect(now).toHaveText('Go back to Warm');
  await expect(chip('Warm')).toContainText('As it is now');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(chip('Snapshot 2')).toContainText('As it is now');

  await chip('Warm').getByRole('button', { name: 'More about Warm' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await name.fill('Warm evening');
  await name.press('Enter');
  await chip('Warm evening').getByRole('button').nth(1).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(chip('Warm evening')).toHaveCount(0);
  await page.getByRole('button', { name: 'Bring back' }).click();
  await expect(chip('Warm evening').locator('img')).toHaveCount(1);
  // What an agent takes is there with the person's, and it sees theirs.
  await call(page, 'snapshots', {
    photoId: null,
    action: 'take',
    snapshotId: null,
    name: 'By the agent',
    strokes: null,
  });
  await expect(chip('By the agent').locator('img')).toHaveCount(1);
  const { snapshots } = (await call(page, 'snapshots', {
    photoId: null,
    action: 'list',
    snapshotId: null,
    name: null,
    strokes: null,
  })) as { snapshots: { name: string }[] };
  expect(snapshots.map((each) => each.name)).toEqual([
    'Warm evening',
    'Snapshot 2',
    'By the agent',
  ]);
});

test('has room for eight lines beside three snapshots, and nothing cut or moved', async ({
  page,
}) => {
  await open(page);
  // The layers, scrolled: they are so when they are back.
  for (let i = 0; i < 12; i++) await put(page, 'layer:shape');
  await settle(page);
  const { layers, stage, column } = ui(page);
  const list = layers.locator('ol').locator('..');
  await list.evaluate((each) => each.scrollTo(0, 120));
  const box = await stage.boundingBox();
  await openHistory(page);
  const { take, snapshots, entries } = historyOf(page);
  for (const name of ['One', LONG_NAME, 'Three']) {
    await take.click();
    await page
      .getByRole('textbox', { name: 'Name of the snapshot' })
      .fill(name);
    await page.keyboard.press('Enter');
  }
  await settle(page);
  await expectNoCutText(page);
  await expectNoHorizontalOverflow(page);
  expect(await stage.boundingBox()).toEqual(box);
  await snapshots
    .getByRole('listitem')
    .filter({ hasText: LONG_NAME })
    .getByRole('button')
    .nth(1)
    .click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await take.click();
  await page.keyboard.press('Enter');
  await settle(page);
  const seen = await entries.evaluate((list) => {
    const room = (list.parentElement as HTMLElement).getBoundingClientRect();
    return [...list.querySelectorAll('li')].filter((each) => {
      const { top, bottom } = each.getBoundingClientRect();
      return top >= room.top - 1 && bottom <= room.bottom + 1;
    }).length;
  });
  expect(seen).toBeGreaterThanOrEqual(8);
  await expect(column).toBeVisible();
  await tabOf(page, 'layers').click();
  await settle(page);
  expect(await list.evaluate((each) => each.scrollTop)).toBe(120);
});

for (const { path, lines } of [
  {
    path: '/',
    lines: [
      '2 changes by Test agent',
      'Exposure 0 → 20',
      'Add artboard',
      'Add artboard',
      'Straighten 0 → 3°',
      'As opened',
    ],
  },
  {
    path: '/ko',
    lines: [
      'Test agent의 변경 2개',
      '노출 0 → 20',
      '아트보드 추가',
      '아트보드 추가',
      '수평 맞추기 0 → 3°',
      '연 때',
    ],
  },
]) {
  test(`says how far the photo was straightened, that a page was added, and what a script did (${path})`, async ({
    page,
  }) => {
    await open(page, path);
    await openHistory(page);
    await page.keyboard.press('c');
    const ruler = ui(page).column.getByRole('slider', {
      name: /^(Straighten|수평 맞추기)$/,
    });
    for (let i = 0; i < 3; i++) await ruler.press('ArrowRight');
    await expect(ruler).toHaveAttribute('aria-valuenow', '3');
    await page.keyboard.press('Escape');
    for (const name of ['Back', 'Inside']) {
      await call(page, 'artboards', {
        photoId: null,
        action: 'add',
        which: null,
        name,
        rect: null,
        gap: null,
        art: null,
      });
    }
    const script = (code: string) =>
      call(page, 'run', { code, timeoutSeconds: null });
    await script(
      `await photo.addLayer({ toolId: 'layer:adjust', values: { exposure: 20 } });`,
    );
    await script(`for (const text of ['One', 'Two'])
      await photo.addLayer({ toolId: 'layer:text', values: { text } });`);
    await expect.poll(() => said(page)).toEqual(lines);
  });
}

for (const { path, lines } of [
  {
    path: '/',
    lines: [
      'Reset crop',
      'Crop',
      'Reset crop',
      'Straighten 0 → 3°',
      'Crop',
      'As opened',
    ],
  },
  {
    path: '/ko',
    lines: [
      '자르기 초기화',
      '자르기',
      '자르기 초기화',
      '수평 맞추기 0 → 3°',
      '자르기',
      '연 때',
    ],
  },
]) {
  test(`says a crop was started over, leveled with it or not (${path})`, async ({
    page,
  }) => {
    await open(page, path);
    await openHistory(page);
    await page.keyboard.press('c');
    const { column } = ui(page);
    const press = (name: RegExp) =>
      column.getByRole('button', { name }).click();
    const ruler = column.getByRole('slider', {
      name: /^(Straighten|수평 맞추기)$/,
    });
    await press(/^(Square|정사각형)$/);
    for (let i = 0; i < 3; i++) await ruler.press('ArrowRight');
    await expect(ruler).toHaveAttribute('aria-valuenow', '3');
    await press(/^(Start over|처음으로)$/);
    await expect(ruler).toHaveAttribute('aria-valuenow', '0');
    await page.locator('[data-crop-handle="0"]').press('Shift+ArrowRight');
    await press(/^(Start over|처음으로)$/);
    await expect.poll(() => said(page)).toEqual(lines);
  });
}

test('is in Korean', async ({ page }) => {
  await open(page, '/ko');
  await fill(page, '노출', 35);
  await openHistory(page);
  const { take, chip } = historyOf(page);
  await take.click();
  await page.getByRole('textbox', { name: '스냅숏 이름' }).press('Enter');
  await expect(chip('스냅숏 1')).toContainText('지금 모습');
  expect(await said(page)).toEqual(['노출 0 → 35', '연 때']);
  await expectNoCutText(page);
});
